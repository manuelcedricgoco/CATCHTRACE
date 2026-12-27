<?php

namespace App\Enums;

enum MovementType: string
{
    case Registration = 'registration';
    case Landing = 'landing';
    case Storage = 'storage';
    case Transfer = 'transfer';
    case Dispatch = 'dispatch';
    case Delivery = 'delivery';
    case Return = 'return';

    /** Types a user records directly. The others are produced by registration and deliveries. */
    public static function manual(): array
    {
        return [self::Landing->value, self::Storage->value, self::Transfer->value];
    }

    /** @return array{0: list<string>, 1: string} allowed source location types and the destination type */
    public function route(): array
    {
        return match ($this) {
            self::Landing => [['catch_area'], 'landing_site'],
            self::Storage => [['catch_area', 'landing_site'], 'storage'],
            self::Transfer => [['storage'], 'storage'],
            default => [[], ''],
        };
    }
}
