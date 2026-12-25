<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Courses get an owner (instructor), a thumbnail and a draft/published status.
 * The old is_active flag becomes the status: inactive courses turn into drafts.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('courses', function (Blueprint $table) {
            $table->foreignId('instructor_id')->nullable()->after('id')->constrained('users')->nullOnDelete();
            $table->string('thumbnail_url', 500)->nullable()->after('price');
            $table->string('status', 20)->default('published')->after('thumbnail_url'); // draft | published
            $table->index(['status', 'id']);
        });

        DB::table('courses')->where('is_active', false)->update(['status' => 'draft']);

        Schema::table('courses', function (Blueprint $table) {
            $table->dropColumn('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('courses', function (Blueprint $table) {
            $table->boolean('is_active')->default(true);
        });

        DB::table('courses')->where('status', 'draft')->update(['is_active' => false]);

        Schema::table('courses', function (Blueprint $table) {
            $table->dropIndex(['status', 'id']);
            $table->dropConstrainedForeignId('instructor_id');
            $table->dropColumn(['thumbnail_url', 'status']);
        });
    }
};
