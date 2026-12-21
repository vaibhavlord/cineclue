import { RoomState } from '../types/multiplayer';
import { MovieFilters } from '../types/movie';
import { syncRoomStateToFirestore } from './firebase';

// The direct (no-API) fallback needs the whole movie archive, so it is loaded only when used
const loadManager = () => import('../game/multiplayerManager');

class ServerRejectionError extends Error {}

/**
 * When the API deliberately rejects a request (e.g. "Room is full", "Only the host can start"),
 * surface that message instead of silently re-running the same logic in the browser.
 * 404/405 still fall through so static hosts without the API keep the direct-Firestore path.
 */
async function getServerRejection(res: Response): Promise<string | null> {
  if (res.status < 400 || res.status >= 500 || res.status === 404 || res.status === 405) {
    return null;
  }
  try {
    const data = await res.json();
    return typeof data?.error === 'string' && data.error ? data.error : null;
  } catch {
    return null;
  }
}

export async function createRoom(
  hostName: string,
  filters: MovieFilters
): Promise<{ code: string; playerId: string; room: RoomState }> {
  try {
    const res = await fetch('/api/multiplayer/room/create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hostName, filters }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.code && data?.room) {
        await syncRoomStateToFirestore(data.room);
        return data;
      }
    }
  } catch (err) {
    console.warn('API createRoom failed, activating direct Firestore sync:', err);
  }

  // Direct Firestore Fallback (bulletproof across all serverless & edge hosts)
  const result = await (await loadManager()).createMultiplayerRoom(hostName, filters);
  await syncRoomStateToFirestore(result.room);
  return result;
}

export async function joinRoom(
  code: string,
  playerName: string
): Promise<{ playerId: string; room: RoomState }> {
  const normCode = code.trim().toUpperCase();

  try {
    const res = await fetch('/api/multiplayer/room/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: normCode, playerName }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.playerId && data?.room) {
        await syncRoomStateToFirestore(data.room);
        return data;
      }
    }

    const rejection = await getServerRejection(res);
    if (rejection) {
      throw new ServerRejectionError(rejection);
    }
  } catch (err) {
    if (err instanceof ServerRejectionError) throw err;
    console.warn('API joinRoom failed, activating direct Firestore sync:', err);
  }

  const result = await (await loadManager()).joinMultiplayerRoom(normCode, playerName);
  if ('error' in result) {
    throw new Error(result.error);
  }

  await syncRoomStateToFirestore(result.room);
  return result;
}

export async function startMatch(
  code: string,
  playerId: string,
  knownRoom?: RoomState
): Promise<RoomState> {
  const normCode = code.trim().toUpperCase();

  // If host already has both players in their synchronized room state, persist to Firestore first
  if (knownRoom && Object.keys(knownRoom.players || {}).length >= 2) {
    await syncRoomStateToFirestore(knownRoom);
  }

  try {
    const res = await fetch('/api/multiplayer/room/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: normCode, playerId }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data?.room) {
        await syncRoomStateToFirestore(data.room);
        return data.room;
      }
    }

    const rejection = await getServerRejection(res);
    if (rejection) {
      throw new ServerRejectionError(rejection);
    }
  } catch (err) {
    if (err instanceof ServerRejectionError) throw err;
    console.warn('API startMatch failed, activating direct Firestore sync:', err);
  }

  const result = await (await loadManager()).startMultiplayerMatch(normCode, playerId);
  if ('error' in result) {
    throw new Error(result.error);
  }

  await syncRoomStateToFirestore(result.room);
  return result.room;
}

export async function submitGuess(
  code: string,
  playerId: string,
  guess: string,
  movieIndex: number
): Promise<{ isCorrect: boolean; awarded: boolean; message?: string; room?: RoomState }> {
  const normCode = code.trim().toUpperCase();

  try {
    const res = await fetch('/api/multiplayer/room/guess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: normCode, playerId, guess, movieIndex }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.room) {
        await syncRoomStateToFirestore(data.room);
      }
      return data;
    }
  } catch (err) {
    console.warn('API submitGuess failed, activating direct Firestore sync:', err);
  }

  const result = await (await loadManager()).submitMultiplayerGuess(normCode, playerId, guess, movieIndex);
  if (result.room) {
    await syncRoomStateToFirestore(result.room);
  }
  return result;
}

export async function leaveRoom(code: string, playerId: string): Promise<void> {
  const normCode = code.trim().toUpperCase();

  try {
    const res = await fetch('/api/multiplayer/room/leave', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: normCode, playerId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.room) {
        await syncRoomStateToFirestore(data.room);
        return;
      }
    }
  } catch {
    // Fall back to direct
  }

  try {
    const result = await (await loadManager()).leaveMultiplayerRoom(normCode, playerId);
    if ('room' in result && result.room) {
      await syncRoomStateToFirestore(result.room);
    }
  } catch {
    // Ignore leave error
  }
}

export async function fetchRoom(code: string): Promise<RoomState | null> {
  const normCode = code.trim().toUpperCase();

  try {
    const res = await fetch(`/api/multiplayer/room/${normCode}`);
    if (res.ok) {
      const data = await res.json();
      if (data?.room) return data.room;
    }
  } catch {
    // Fall back to direct
  }

  try {
    const result = await (await loadManager()).getMultiplayerRoom(normCode);
    if ('error' in result) return null;
    return result.room || null;
  } catch {
    return null;
  }
}
