<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Resources\RecordResource;
use App\Models\Attachment;
use App\Records\AttachmentRecord;
use App\Support\WriteGate;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AttachmentController extends Controller
{
    /** Safe to repeat: the same UUID with the same file returns the stored photo. */
    public function store(Request $request, AttachmentRecord $definition): JsonResponse
    {
        $definition->authorize('upload', $request->user());
        $data = $request->validate([
            'uuid' => ['required', 'uuid'],
            'subject_type' => ['required', Rule::in(array_keys(AttachmentRecord::SUBJECTS))],
            'subject_uuid' => ['required', 'uuid'],
            'captured_at' => ['required', 'date'],
            // "image" and "mimes" read the file content, not the name the client sent.
            'file' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192', 'dimensions:max_width=8000,max_height=8000'],
        ]);
        $file = $request->file('file');
        $hash = hash_file('sha256', $file->getRealPath());

        [$attachment, $created] = WriteGate::run(function () use ($data, $file, $hash, $request) {
            $existing = Attachment::withTrashed()->where('uuid', $data['uuid'])->first();
            if ($existing !== null) {
                abort_unless(hash_equals($existing->sha256, $hash) && $existing->created_by === $request->user()->id, 409, 'Another photo already uses this identifier.');

                return [$existing, false];
            }
            $subject = AttachmentRecord::SUBJECTS[$data['subject_type']]::where('uuid', $data['subject_uuid'])->first()
                ?? throw ValidationException::withMessages(['subject_uuid' => 'The related record was not found. It may not be synchronized yet.']);

            return [Attachment::create([
                'uuid' => $data['uuid'],
                'subject_type' => $data['subject_type'],
                'subject_id' => $subject->id,
                // Private disk and a generated name. The original name is never used.
                'path' => $file->storeAs('attachments/'.now()->format('Y/m'), $data['uuid'].'.'.$file->extension(), 'local'),
                'mime_type' => $file->getMimeType(),
                'size_bytes' => $file->getSize(),
                'sha256' => $hash,
                'captured_at' => CarbonImmutable::parse($data['captured_at'])->utc(),
                'device_id' => $request->header('X-Device-Id'),
            ]), true];
        });

        return (new RecordResource($attachment))->response()->setStatusCode($created ? 201 : 200);
    }

    public function show(Attachment $attachment): StreamedResponse
    {
        abort_unless(Storage::disk('local')->exists($attachment->path), 404, 'The photo file is missing.');

        return Storage::disk('local')->response($attachment->path, $attachment->uuid, ['Content-Type' => $attachment->mime_type, 'Content-Disposition' => 'inline']);
    }
}
