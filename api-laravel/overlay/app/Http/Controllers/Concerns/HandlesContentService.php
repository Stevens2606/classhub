<?php

namespace App\Http\Controllers\Concerns;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;

/**
 * Runs a call to the Go content service and turns its failures into responses:
 * its 404/409/422 answers are the client's fault and are passed on, an outage is a 503.
 */
trait HandlesContentService
{
    private const PASS_THROUGH_STATUSES = [404, 409, 422];

    protected function guardContent(callable $action, string $unavailableMessage): JsonResponse
    {
        try {
            return $action();
        } catch (RequestException $e) {
            $status = $e->response->status();
            if (in_array($status, self::PASS_THROUGH_STATUSES, true)) {
                $message = $status === 404 ? 'Not found.' : (string) $e->response->json('error', 'Request rejected.');

                return response()->json(['message' => $message], $status);
            }

            return $this->contentUnavailable($e, $unavailableMessage);
        } catch (ConnectionException $e) {
            return $this->contentUnavailable($e, $unavailableMessage);
        }
    }

    private function contentUnavailable(\Throwable $e, string $message): JsonResponse
    {
        Log::warning('Content service unavailable: '.$e->getMessage());

        return response()->json(['message' => $message], 503);
    }
}
