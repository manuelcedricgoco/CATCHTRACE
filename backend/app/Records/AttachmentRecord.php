<?php

namespace App\Records;

use App\Enums\Role;
use App\Models\Attachment;
use App\Models\HandlingLog;
use App\Models\Inspection;
use Illuminate\Database\Eloquent\Model;

/** Photo details. The file itself is uploaded through AttachmentController. */
class AttachmentRecord extends RecordDefinition
{
    public const SUBJECTS = ['inspections' => Inspection::class, 'handling_logs' => HandlingLog::class];

    public function model(): string
    {
        return Attachment::class;
    }

    public function permissions(): array
    {
        return ['upload' => Role::cases()];
    }

    public function rules(?Model $record): array
    {
        return [];
    }

    public function fields(): array
    {
        return ['subject_type', 'mime_type', 'size_bytes', 'captured_at'];
    }

    public function present(Model $record): array
    {
        return [...parent::present($record), 'subject_uuid' => self::SUBJECTS[$record->subject_type]::withTrashed()->whereKey($record->subject_id)->value('uuid')];
    }
}
