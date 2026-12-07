export function createSocketAuthentication({ verifyToken, findActiveUser, onLookupError = () => {} }) {
  return async function authenticateSocket(socket, next) {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error('Authentication required'));
      const claims = verifyToken(token);
      if (!claims || typeof claims.sub !== 'string' || !/^[a-f0-9]{24}$/i.test(claims.sub)) return next(new Error('Invalid session'));
      let user;
      try {
        user = await findActiveUser(claims.sub);
      } catch (error) {
        onLookupError(error);
        return next(new Error('Invalid session'));
      }
      if (!user) return next(new Error('Invalid session'));
      socket.data.userId = String(user._id);
      return next();
    } catch {
      return next(new Error('Invalid session'));
    }
  };
}
