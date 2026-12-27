<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\AccountRequest;
use App\Http\Resources\AccountResource;
use App\Models\User;
use App\Services\AccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class AccountController extends Controller
{
    public function __construct(private AccountService $accounts) {}

    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', User::class);

        return response()->json(['data' => AccountResource::collection(User::orderBy('account_slot')->get()), 'limit' => User::ACCOUNT_LIMIT]);
    }

    public function store(AccountRequest $request): JsonResponse
    {
        Gate::authorize('create', User::class);

        return (new AccountResource($this->accounts->create($request->validated())))->response()->setStatusCode(201);
    }

    public function update(AccountRequest $request, User $account): AccountResource
    {
        Gate::authorize('update', $account);

        return new AccountResource($this->accounts->update($account, $request->validated()));
    }

    public function setActive(Request $request, User $account): AccountResource
    {
        Gate::authorize('update', $account);

        return new AccountResource($this->accounts->setActive($account, $request->validate(['is_active' => ['required', 'boolean']])['is_active']));
    }
}
