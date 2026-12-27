<?php

namespace App\Http\Requests;

use App\Services\Reports\ReportCatalog;
use Illuminate\Foundation\Http\FormRequest;

class ReportRequest extends FormRequest
{
    public function authorize(): bool
    {
        abort_unless(isset(ReportCatalog::all()[$this->route('report')]), 404, 'Unknown report.');

        return isset(ReportCatalog::for($this->user())[$this->route('report')]);
    }

    public function rules(): array
    {
        return [
            'from' => ['required', 'date_format:Y-m-d'],
            'to' => ['required', 'date_format:Y-m-d', 'after_or_equal:from'],
            'search' => ['nullable', 'string', 'max:100'],
            'species' => ['nullable', 'uuid'],
            'operator' => ['nullable', 'uuid'],
            'facility' => ['nullable', 'uuid'],
            'format' => ['sometimes', 'in:pdf,xlsx'],
        ];
    }
}
