export function createSocketAuthentication({ verifyToken, findActiveUser }) {
  return async function authenticateSocket(socket, next) {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const claims = verifyToken(token);
      if (!claims || typeof claims.sub !== 'string') return next(new Error('Invalid session'));
      const user = await findActiveUser(claims.sub);
      if (!user) return next(new Error('Invalid session'));
      socket.data.userId = String(user._id);
      return next();
    } catch {
      return next(new Error('Invalid session'));
    }
  };
}
