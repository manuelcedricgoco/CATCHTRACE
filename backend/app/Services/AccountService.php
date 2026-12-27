<?php

namespace App\Services;

use App\Enums\Role;
use App\Exceptions\DomainRuleException;
use App\Models\User;
use App\Support\SyncSequence;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

class AccountService
{
    /**
     * Creates an account, never more than three.
     *
     * The locked counter row makes simultaneous requests wait for each other. The unique
     * account_slot column (limited to 1-3 by a CHECK) refuses a fourth row even if code elsewhere
     * skips this method.
     */
    public function create(array $data, bool $onlyIfFirst = false): User
    {
        try {
            return DB::transaction(function () use ($data, $onlyIfFirst) {
                SyncSequence::next('accounts');
                $taken = User::query()->orderBy('account_slot')->pluck('account_slot')->all();

                if ($onlyIfFirst && $taken !== []) {
                    throw new DomainRuleException('already_set_up', 'CATCHTRACE is already set up. Ask the administrator for an account.', status: 403);
                }
                $free = array_values(array_diff(range(1, User::ACCOUNT_LIMIT), $taken));
                if ($free === []) {
                    throw $this->limitReached();
                }

                $user = User::create([...$data, 'account_slot' => $free[0], 'is_active' => true]);
                AuditService::write('account_created', "Created {$user->role->label()} account for {$user->name}", 'users', $user->uuid, null, $user->only(['name', 'email', 'role']), auth()->id() ?? $user->id);

                return $user;
            }, 3);
        } catch (UniqueConstraintViolationException $e) {
            throw str_contains($e->getMessage(), 'account_slot') ? $this->limitReached() : $e;
        }
    }

    public function update(User $user, array $data): User
    {
        return DB::transaction(function () use ($user, $data) {
            SyncSequence::lock('accounts');
            $user->refresh();
            if (isset($data['role']) && Role::from($data['role']) !== Role::Administrator) {
                $this->keepAnAdministrator($user);
            }
            $before = $user->only(['name', 'email', 'role']);
            $user->fill($data);
            $passwordChanged = $user->isDirty('password');
            $user->save();
            if ($passwordChanged) {
                $user->tokens()->when($user->is(auth()->user()), fn ($q) => $q->whereKeyNot($user->currentAccessToken()?->getKey()))->delete();
            }
            AuditService::write('account_updated', "Updated account of {$user->name}".($passwordChanged ? ' and reset the password' : ''), 'users', $user->uuid, $before, $user->only(['name', 'email', 'role']));

            return $user;
        });
    }

    public function setActive(User $user, bool $active): User
    {
        return DB::transaction(function () use ($user, $active) {
            SyncSequence::lock('accounts');
            $user->refresh();
            if (! $active) {
                if ($user->is(auth()->user())) {
                    throw new DomainRuleException('own_account', 'You cannot deactivate the account you are using.');
                }
                $this->keepAnAdministrator($user);
                $user->tokens()->delete();
            }
            $user->update(['is_active' => $active]);
            AuditService::write($active ? 'account_activated' : 'account_deactivated', ($active ? 'Activated' : 'Deactivated')." account of {$user->name}", 'users', $user->uuid);

            return $user;
        });
    }

    private function keepAnAdministrator(User $user): void
    {
        $others = User::where('role', Role::Administrator)->where('is_active', true)->whereKeyNot($user->id)->exists();
        if ($user->hasRole(Role::Administrator) && $user->is_active && ! $others) {
            throw new DomainRuleException('last_administrator', 'At least one active Administrator is required.');
        }
    }

    private function limitReached(): DomainRuleException
    {
        return new DomainRuleException('account_limit_reached', 'All '.User::ACCOUNT_LIMIT.' accounts are in use. CATCHTRACE allows a maximum of three registered accounts, including deactivated ones.', ['limit' => User::ACCOUNT_LIMIT], 409);
    }
}
