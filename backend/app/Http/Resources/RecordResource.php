<?php

namespace App\Http\Resources;

use App\Records\RecordRegistry;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class RecordResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return app(RecordRegistry::class)->get($this->resource->getTable())->present($this->resource);
    }
}
