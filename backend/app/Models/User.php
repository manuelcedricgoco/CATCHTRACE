<?php

namespace App\Models;

use App\Enums\Role;
use App\Support\SyncSequence;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Support\Str;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens;

    /** The capstone scope allows three registered accounts, active or not. */
    public const ACCOUNT_LIMIT = 3;

    protected $fillable = ['name', 'email', 'password', 'role', 'is_active', 'account_slot', 'last_login_at'];

    protected $hidden = ['password'];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'role' => Role::class,
            'is_active' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::creating(fn (self $user) => $user->uuid ??= (string) Str::uuid());
        static::saving(function (self $user) {
            // Only what other devices display travels through sync.
            if (! $user->exists || $user->isDirty(['name', 'role', 'is_active'])) {
                $user->sync_seq = SyncSequence::next();
            }
        });
    }

    public function hasRole(Role ...$roles): bool
    {
        return in_array($this->role, $roles, true);
    }

    public function getRouteKeyName(): string
    {
        return 'uuid';
    }
}
