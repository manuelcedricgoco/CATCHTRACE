<?php

namespace App\Support;

/** Allowed values for the simple choice fields. The app shows the same lists. */
final class Options
{
    public const OPERATOR_TYPES = ['individual', 'cooperative', 'company'];

    public const VESSEL_TYPES = ['non_motorized', 'motorized', 'commercial'];

    public const LOCATION_TYPES = ['catch_area', 'landing_site', 'storage', 'delivery_destination'];

    public const STORAGE_TYPES = ['ice_box', 'chiller', 'cold_room', 'freezer'];

    public const PRODUCT_CONDITIONS = ['fresh_chilled', 'frozen'];

    public const MEASUREMENT_POINTS = ['product_core', 'storage_air', 'transport_air'];

    public const METHODS = ['manual', 'sensor'];

    public const HANDLING_ACTIVITIES = ['icing', 're_icing', 'washing', 'sorting', 'gutting', 'packing', 'freezing', 'thawing', 'loading', 'unloading', 'other'];

    public const HANDLING_CONDITIONS = ['satisfactory', 'needs_attention'];

    public const GRADES = ['good', 'acceptable', 'poor', 'rejected'];

    public const SENSORY = ['fresh', 'slightly_changed', 'deteriorated'];
}
