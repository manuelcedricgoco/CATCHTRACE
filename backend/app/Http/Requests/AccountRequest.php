<?php

namespace App\Http\Requests;

use App\Enums\Role;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

class AccountRequest extends FormRequest
{
    public function rules(): array
    {
        $account = $this->route('account');
        $needed = $account ? 'sometimes' : 'required';

        return [
            'name' => [$needed, 'required', 'string', 'max:120'],
            'email' => [$needed, 'required', 'string', 'email', 'max:190', Rule::unique('users')->ignore($account)],
            'password' => [$needed, 'required', 'string', 'max:200', self::passwordRule()],
            'role' => $this->routeIs('auth.setup') ? ['prohibited'] : [$needed, 'required', Rule::enum(Role::class)],
        ];
    }

    public static function passwordRule(): Password
    {
        return Password::min(10)->letters()->numbers();
    }
}
