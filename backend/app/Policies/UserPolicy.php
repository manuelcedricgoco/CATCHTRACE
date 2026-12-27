<?php

namespace App\Policies;

use App\Enums\Role;
use App\Models\User;

/** Only administrators see or change accounts. */
class UserPolicy
{
    public function before(User $user): ?bool
    {
        return $user->hasRole(Role::Administrator) ? null : false;
    }

    public function viewAny(): bool
    {
        return true;
    }

    public function create(): bool
    {
        return true;
    }

    public function update(): bool
    {
        return true;
    }
}
