<?php

namespace App\Services\Risk;

interface RiskEngine
{
    /** @return array{engine:string, model_version:string, risk_level:string, score:float, probability:?float, factors:list<array>} */
    public function assess(array $features): array;
}
