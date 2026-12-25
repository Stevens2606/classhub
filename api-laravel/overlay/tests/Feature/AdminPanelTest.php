<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\ActsWithRoles;
use Tests\Concerns\CreatesCatalog;
use Tests\TestCase;

/** Promos, the sales report, roles, and the create-admin command. */
class AdminPanelTest extends TestCase
{
    use ActsWithRoles;
    use CreatesCatalog;
    use RefreshDatabase;

    public function test_promos_reports_and_users_are_admin_only(): void
    {
        $promo = $this->promo();

        foreach ([User::STUDENT, User::INSTRUCTOR] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/admin/promos')->assertForbidden();
            $this->postJson('/api/admin/promos', ['code' => 'NEW', 'type' => 'fixed', 'value' => 1000])->assertForbidden();
            $this->deleteJson("/api/admin/promos/{$promo->id}")->assertForbidden();
            $this->getJson('/api/admin/reports/sales')->assertForbidden();
            $this->getJson('/api/admin/users')->assertForbidden();
        }
        $this->assertDatabaseCount('promos', 1);
    }

    public function test_an_admin_manages_promos(): void
    {
        $this->actingAsRole(User::ADMIN);

        $id = $this->postJson('/api/admin/promos', ['code' => ' akhirtahun ', 'type' => 'percent', 'value' => 20, 'max_uses' => 10])
            ->assertCreated()
            ->assertJsonPath('data.code', 'AKHIRTAHUN')
            ->json('data.id');

        $this->putJson("/api/admin/promos/{$id}", ['code' => 'AKHIRTAHUN', 'type' => 'percent', 'value' => 25, 'is_active' => false])
            ->assertOk()
            ->assertJsonPath('data.value', 25)
            ->assertJsonPath('data.is_active', false);

        $this->deleteJson("/api/admin/promos/{$id}")->assertNoContent();
    }

    public function test_promo_input_is_validated(): void
    {
        $this->promo('WELCOME10');
        $this->actingAsRole(User::ADMIN);

        $this->postJson('/api/admin/promos', ['code' => 'welcome10', 'type' => 'percent', 'value' => 150])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['code', 'value']);
        $this->postJson('/api/admin/promos', ['code' => 'a b', 'type' => 'gift', 'value' => 0])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['code', 'type', 'value']);
    }

    public function test_a_used_promo_cannot_be_deleted_or_limited_below_its_use(): void
    {
        $promo = $this->promo('HEMAT', 'fixed', 5000, ['used_count' => 3]);
        $this->actingAsRole(User::ADMIN);

        $this->deleteJson("/api/admin/promos/{$promo->id}")->assertStatus(409);
        $this->putJson("/api/admin/promos/{$promo->id}", ['code' => 'HEMAT', 'type' => 'fixed', 'value' => 5000, 'max_uses' => 2])
            ->assertStatus(422)
            ->assertJsonValidationErrors('max_uses');
        $this->assertModelExists($promo);
    }

    public function test_the_sales_report_sums_paid_orders_in_the_date_range(): void
    {
        $student = User::factory()->create();
        $laravel = $this->course(200000, ['title' => 'Laravel Dasar']);
        $go = $this->course(100000, ['title' => 'Go untuk Pemula']);

        $this->travelTo(now()->setDate(2026, 3, 10));
        $this->order($student, $laravel, Order::PAID);
        $this->order($student, $laravel, Order::PAID, 180000);
        $this->order($student, $go, Order::PAID);
        $this->order($student, $go, Order::PENDING);
        $this->order($student, $go, Order::FAILED);
        $this->travelTo(now()->setDate(2026, 5, 1));
        $this->order($student, $go, Order::PAID); // outside the range
        $this->travelBack();

        $this->actingAsRole(User::ADMIN);
        $this->getJson('/api/admin/reports/sales?from=2026-03-01&to=2026-03-31')
            ->assertOk()
            ->assertJsonPath('data.revenue', 480000)
            ->assertJsonPath('data.paid_orders', 3)
            ->assertJsonPath('data.orders_by_status', ['pending' => 1, 'paid' => 3, 'failed' => 1, 'expired' => 0, 'cancelled' => 0, 'refunded' => 0])
            ->assertJsonPath('data.top_courses.0.title', 'Laravel Dasar')
            ->assertJsonPath('data.top_courses.0.orders', 2)
            ->assertJsonPath('data.top_courses.0.revenue', 380000)
            ->assertJsonPath('data.top_courses.1.title', 'Go untuk Pemula');

        $this->getJson('/api/admin/reports/sales?from=2026-03-31&to=2026-03-01')
            ->assertStatus(422)
            ->assertJsonValidationErrors('to');
    }

    public function test_an_admin_appoints_instructors_but_cannot_change_their_own_role(): void
    {
        $admin = $this->actingAsRole(User::ADMIN);
        $user = User::factory()->create(['name' => 'Rina Aulia']);

        $this->getJson('/api/admin/users?search=rina')->assertOk()->assertJsonPath('data.0.role', 'student');
        $this->putJson("/api/admin/users/{$user->id}/role", ['role' => 'instructor'])
            ->assertOk()
            ->assertJsonPath('data.role', 'instructor');
        $this->putJson("/api/admin/users/{$user->id}/role", ['role' => 'owner'])->assertStatus(422);
        $this->putJson("/api/admin/users/{$admin->id}/role", ['role' => 'student'])->assertStatus(409);
        $this->assertSame(User::ADMIN, $admin->fresh()->role);
    }

    public function test_registration_cannot_choose_a_role_and_me_shows_the_role(): void
    {
        $this->postJson('/api/auth/register', [
            'name' => 'Penyusup', 'email' => 'penyusup@example.com', 'password' => 'password123',
            'password_confirmation' => 'password123', 'role' => 'admin',
        ])->assertSuccessful();

        $user = User::where('email', 'penyusup@example.com')->firstOrFail();
        $this->assertSame(User::STUDENT, $user->fresh()->role);

        $this->actingAs($user)->getJson('/api/auth/me')->assertJsonPath('user.role', 'student');
    }

    public function test_the_create_admin_command_creates_or_promotes_an_account(): void
    {
        $this->artisan('classhub:create-admin', ['email' => 'Admin@Example.com', '--name' => 'Admin', '--password' => 'rahasia123'])
            ->assertSuccessful();
        $admin = User::where('email', 'admin@example.com')->firstOrFail();
        $this->assertSame(User::ADMIN, $admin->role);
        $this->assertNotNull($admin->email_verified_at);

        $existing = User::factory()->create(['email' => 'guru@example.com']);
        $this->artisan('classhub:create-admin', ['email' => 'guru@example.com'])->assertSuccessful();
        $this->assertSame(User::ADMIN, $existing->fresh()->role);

        $this->artisan('classhub:create-admin', ['email' => 'bukan-email'])->assertFailed();
        $this->artisan('classhub:create-admin', ['email' => 'baru@example.com', '--password' => 'pendek'])->assertFailed();
        $this->assertDatabaseMissing('users', ['email' => 'baru@example.com']);
    }
}
