<?php

namespace App\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** A valid request that breaks a business rule. Carries a stable code the app can act on. */
class DomainRuleException extends RuntimeException
{
    public function __construct(public readonly string $rule, string $message, public readonly array $details = [], public readonly int $status = 422)
    {
        parent::__construct($message);
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'code' => $this->rule, 'details' => (object) $this->details], $this->status);
    }

    public function report(): bool
    {
        return true; // Expected outcome, not an error to log.
    }
}
