<?php

namespace App\Models;

use App\Models\Concerns\Syncable;
use Illuminate\Database\Eloquent\Model;

class Attachment extends Model
{
    use Syncable;

    protected $table = 'attachments';

    protected $guarded = ['id'];

    protected function casts(): array
    {
        return ['captured_at' => 'datetime', 'size_bytes' => 'integer'];
    }
}
