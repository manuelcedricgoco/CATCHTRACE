<?php

namespace App\Enums;

enum Role: string
{
    case Administrator = 'administrator';
    case Operator = 'operator';
    case Inspector = 'field_inspector';

    public function label(): string
    {
        return match ($this) {
            self::Administrator => 'Administrator',
            self::Operator => 'Operator',
            self::Inspector => 'Field Inspector',
        };
    }

    /** @return list<string> */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
