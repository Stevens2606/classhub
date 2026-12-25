<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MaterialProgress extends Model
{
    public $timestamps = false;

    protected $table = 'material_progress';

    protected $fillable = ['user_id', 'course_id', 'material_id', 'completed_at'];

    protected $casts = ['completed_at' => 'datetime'];
}
