<?php

namespace App\Enums;

/** Always derived from the batch's movements, never set by a user. */
enum BatchStatus: string
{
    case Registered = 'registered';
    case Landed = 'landed';
    case InStorage = 'in_storage';
    case InTransit = 'in_transit';
    case PartiallyDelivered = 'partially_delivered';
    case Delivered = 'delivered';
}
