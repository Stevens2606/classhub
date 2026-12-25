<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Order;
use App\Models\Promo;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** Promo codes. Admin only. */
class PromoController extends Controller
{
    public function index(): JsonResponse
    {
        return response()->json(['data' => Promo::latest('id')->get()]);
    }

    public function store(Request $request): JsonResponse
    {
        $promo = Promo::create($this->validated($request));

        return response()->json(['data' => $promo], 201);
    }

    public function update(Request $request, Promo $promo): JsonResponse
    {
        $promo->update($this->validated($request, $promo));

        return response()->json(['data' => $promo->fresh()]);
    }

    /** A promo that was used keeps the order history readable: deactivate it instead. */
    public function destroy(Promo $promo): JsonResponse
    {
        if ($promo->used_count > 0 || Order::where('promo_id', $promo->id)->exists()) {
            return response()->json(['message' => 'This promo has been used. Deactivate it instead.'], 409);
        }
        $promo->delete();

        return response()->json(null, 204);
    }

    private function validated(Request $request, ?Promo $promo = null): array
    {
        // Codes are stored in upper case, the same way students type them at checkout.
        $request->merge(['code' => strtoupper(trim((string) $request->input('code')))]);

        $data = $request->validate([
            'code' => ['required', 'string', 'regex:/^[A-Z0-9_-]{3,30}$/', Rule::unique('promos', 'code')->ignore($promo?->id)],
            'type' => ['required', Rule::in(['percent', 'fixed'])],
            'value' => ['required', 'integer', 'min:1', $request->input('type') === 'percent' ? 'max:100' : 'max:100000000'],
            'max_uses' => ['nullable', 'integer', 'min:1', 'max:1000000'],
            'expires_at' => ['nullable', 'date'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        if ($promo && isset($data['max_uses']) && $data['max_uses'] < $promo->used_count) {
            abort(response()->json([
                'message' => 'The usage limit cannot be lower than the number of times it was already used.',
                'errors' => ['max_uses' => ['The usage limit cannot be lower than the number of times it was already used.']],
            ], 422));
        }

        return $data;
    }
}
