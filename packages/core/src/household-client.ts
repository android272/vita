import {
  isHouseholdRole,
  type HouseholdMemberListResponse,
  type HouseholdMemberSummary,
} from '@vita/types';
import { ApiClientError, isAbortError } from './api-error.js';

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface HouseholdClientDeps {
  baseUrl: string;
  fetchImpl: FetchImpl;
}

const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export function createHouseholdClient(deps: HouseholdClientDeps): {
  listHouseholdMembers: (
    signal?: AbortSignal,
  ) => Promise<HouseholdMemberListResponse>;
} {
  return {
    async listHouseholdMembers(signal) {
      const label = 'GET /household/members';
      const url = `${deps.baseUrl}/household/members`;
      let response: Response;
      try {
        response = await deps.fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        });
      } catch (error: unknown) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new ApiClientError(`Could not reach the Vita API at ${url}.`, {
          status: null,
          url,
          cause: error,
        });
      }
      if (!response.ok) {
        const detail = await readErrorDetail(response);
        throw new ApiClientError(
          `${label} failed (${response.status})${detail}.`,
          { status: response.status, url },
        );
      }
      let body: unknown;
      try {
        body = await response.json();
      } catch (error: unknown) {
        throw new ApiClientError(`${label} returned a body that is not JSON.`, {
          status: response.status,
          url,
          cause: error,
        });
      }
      return parseMemberList(body, url, response.status);
    },
  };
}

function parseMemberList(
  body: unknown,
  url: string,
  status: number,
): HouseholdMemberListResponse {
  const label = 'GET /household/members';
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new ApiClientError(
      `${label} returned a body that is not an object.`,
      {
        status,
        url,
      },
    );
  }
  const record = body as Record<string, unknown>;
  if (!Array.isArray(record.members)) {
    throw new ApiClientError(`${label} returned members that are not a list.`, {
      status,
      url,
    });
  }
  return {
    members: record.members.map((entry, index) =>
      parseMember(entry, index, label, url, status),
    ),
  };
}

function parseMember(
  value: unknown,
  index: number,
  label: string,
  url: string,
  status: number,
): HouseholdMemberSummary {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned members[${index}] that is not an object.`,
      { status, url },
    );
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || typeof record.displayName !== 'string') {
    throw new ApiClientError(
      `${label} returned a member without an id and display name.`,
      { status, url },
    );
  }
  if (typeof record.role !== 'string' || !isHouseholdRole(record.role)) {
    throw new ApiClientError(
      `${label} returned a household role that is not ADMIN or MEMBER.`,
      { status, url },
    );
  }
  return {
    id: record.id,
    displayName: record.displayName,
    role: record.role,
  };
}

async function readErrorDetail(response: Response): Promise<string> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return '';
  }
  const trimmed = text.trim();
  if (trimmed === '') {
    return '';
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'message' in parsed &&
      typeof parsed.message === 'string' &&
      parsed.message.trim() !== ''
    ) {
      return `: ${parsed.message.trim().replace(CONNECTION_URL, (_match, scheme: string) => `${scheme.toLowerCase()}://***`)}`;
    }
  } catch {
    // The body is not JSON. Fall through to clipped text.
  }
  return `: ${trimmed.slice(0, 200)}`;
}
