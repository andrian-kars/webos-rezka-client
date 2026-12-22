'use strict';

const METHODS = new Set(['status', 'configure', 'checkMirror', 'login', 'logout', 'catalog', 'collections', 'search', 'suggest', 'details', 'person', 'partRatings', 'trailer', 'comments', 'streams', 'thumbnails', 'subtitle', 'newEpisodes', 'bookmarkLists', 'createBookmarkList', 'renameBookmarkList', 'deleteBookmarkList', 'bookmarks', 'setBookmark', 'setEpisodeWatched', 'continueWatching', 'progress', 'saveProgress']);
const MESSAGES = {
  INVALID_INPUT: 'Check the data you entered.',
  AUTH_REQUIRED: 'Sign in to your HDRezka account.',
  BAD_CREDENTIALS: 'The site rejected the username or password.',
  LOGIN_FAILED: 'Could not confirm the sign-in. Check your username and password.',
  NETWORK_ERROR: 'Could not reach the site. Check your connection.',
  TIMEOUT: 'The site did not respond in time. Please try again.',
  REQUEST_TIMEOUT: 'The site did not respond in time. Please try again.',
  ABORTED: 'Request cancelled.',
  UNSUPPORTED_PROTOCOL: 'The site\'s response format changed, or this action is not available yet.',
  CHALLENGE_UNSUPPORTED: 'The site changed its access check. A compatible app version is needed.',
  CHALLENGE_FAILED: 'Could not pass the site\'s access check. Try again later.',
  CHALLENGE_LIMIT: 'The site\'s access check took too long or was too complex.',
  UNTRUSTED_URL: 'The site redirected the request to an unsupported address.',
  UNSAFE_URL: 'The request address is not allowed.',
  BLOCKED_URL: 'The request address is not allowed.',
  UNSUPPORTED_CHALLENGE: 'The site changed its access check. A compatible app version is needed.',
  REDIRECT_LIMIT: 'The site redirects the request too many times.',
  RESPONSE_TOO_LARGE: 'The site\'s response is too large.',
  INVALID_RESPONSE: 'The site returned data in an unexpected format.',
  INVALID_REQUEST: 'Invalid request parameters.',
  SESSION_STORAGE: 'Could not save the session on this device.',
  SESSION_CHANGED: 'The session changed. Please try again.',
  TLS_ERROR: 'Could not verify a secure connection to the site.',
  HTTP_ERROR: 'The site returned an error. Try again later.',
  INTERNAL_ERROR: 'Could not complete the action. Please try again.',
};

function createDispatcher(provider) {
  return async function rpc(request) {
    if (!request || !METHODS.has(request.method) || !request.params || typeof request.params !== 'object' || Array.isArray(request.params)) {
      return { returnValue: false, errorCode: 'INVALID_INPUT', errorText: MESSAGES.INVALID_INPUT, retryable: false };
    }
    try {
      return { returnValue: true, result: await provider.dispatch(request.method, request.params) };
    } catch (error) {
      const code = typeof error.code === 'string' && /^[A-Z_]{3,40}$/.test(error.code) ? error.code : 'INTERNAL_ERROR';
      const text = typeof error.publicMessage === 'string' ? error.publicMessage.slice(0,500) : MESSAGES[code] || MESSAGES.INTERNAL_ERROR;
      return { returnValue: false, errorCode: code, errorText: text, retryable: error.retryable === true };
    }
  };
}

module.exports = { createDispatcher };
