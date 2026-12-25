<?php

namespace Tests\Concerns;

use App\Models\User;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;

/** Users with a role, and a fake content service that answers by "METHOD /path". */
trait ActsWithRoles
{
    protected function userWithRole(string $role, array $attributes = []): User
    {
        return User::factory()->create(['role' => $role] + $attributes);
    }

    protected function actingAsRole(string $role, array $attributes = []): User
    {
        return tap($this->userWithRole($role, $attributes), fn (User $user) => Sanctum::actingAs($user));
    }

    /**
     * $routes maps "METHOD /path" (query string ignored) to a response body (200), a ready made
     * response, or a closure that receives the request and returns a response. Anything else answers 404 like the real service.
     */
    protected function fakeContent(array $routes): void
    {
        Http::fake(function (Request $request) use ($routes) {
            $key = $request->method().' '.parse_url($request->url(), PHP_URL_PATH);
            if (! array_key_exists($key, $routes)) {
                return Http::response(['error' => 'not found'], 404);
            }

            $answer = $routes[$key];
            if ($answer instanceof \Closure) {
                return $answer($request);
            }

            return is_array($answer) ? Http::response(['data' => $answer]) : $answer;
        });
    }

    /** Asserts that nothing but reads (GET) reached the content service. */
    protected function assertNoContentChanges(): void
    {
        Http::assertNotSent(fn (Request $request) => $request->method() !== 'GET');
    }
}
