import type { PubSubClient, RealtimeChannel } from '@ably/pubsub-device';

/**
 * Ably token endpoint (Cloudflare Worker). The Worker holds the real Ably key and
 * answers with a short-lived signed token, so no key is included in this bundle.
 * Friends join over Ably channels instead of a direct WebRTC link, so it works
 * across networks, mobile data and strict firewalls.
 */
const AUTH_URL =
  (import.meta.env.VITE_ABLY_AUTH_URL as string | undefined)?.trim() ||
  'https://tabletop-gp-auth.tazzcderq.workers.dev/token';

/** Optional local development key (.env.local). Never used in production builds. */
const DEV_KEY = ((import.meta.env.VITE_ABLY_KEY as string | undefined) ?? '').trim();

const ROOM_CHANNEL_PREFIX = 'cramjam-v1:room:';

export function roomChannel(client: PubSubClient, code: string): RealtimeChannel {
  return client.channels.get(`${ROOM_CHANNEL_PREFIX}${code.trim().toUpperCase()}`);
}

/** Create the Ably client for one player and wait until it is connected. */
export async function openAblyClient(clientId: string, timeoutMs = 12000): Promise<PubSubClient> {
  const { createClient } = await import('@ably/pubsub-device');
  const options = DEV_KEY
    ? { key: DEV_KEY, clientId, echoMessages: false, logLevel: 0 }
    : {
        authUrl: `${AUTH_URL}${AUTH_URL.includes('?') ? '&' : '?'}clientId=${encodeURIComponent(clientId)}`,
        clientId,
        echoMessages: false,
        logLevel: 0,
      };
  const client = createClient(options);

  await new Promise<void>((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    const timer = window.setTimeout(
      () => finish(new Error('The room service took too long to answer. Check your connection and try again.')),
      timeoutMs,
    );
    client.connection.on((change) => {
      if (change.current === 'connected') finish();
      else if (change.current === 'failed' || change.current === 'suspended') {
        finish(new Error(change.reason?.message || 'Could not connect to the room service. Check your connection and try again.'));
      }
    });
  });

  return client;
}
