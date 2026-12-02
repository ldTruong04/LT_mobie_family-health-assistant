const { getDefaultConfig } = require('expo/metro-config');
const http = require('http');
const https = require('https');

const config = getDefaultConfig(__dirname);

const existingEnhanceMiddleware = config.server?.enhanceMiddleware;

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const baseMiddleware = existingEnhanceMiddleware
      ? existingEnhanceMiddleware(metroMiddleware, metroServer)
      : metroMiddleware;

    return (req, res, next) => {
      if (req.url && (req.url.startsWith('/api/') || req.url === '/api')) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => {
          const bodyBuffer = Buffer.concat(chunks);
          const forwardHeaders = { ...req.headers };
          delete forwardHeaders.host;
          delete forwardHeaders['content-length'];
          if (bodyBuffer.length > 0) {
            forwardHeaders['content-length'] = String(bodyBuffer.length);
          }

          const proxyToCloud = () => {
            const cloudReq = https.request(
              {
                hostname: 'family-health-assistant-production-9491b214.up.railway.app',
                port: 443,
                path: req.url,
                method: req.method,
                headers: {
                  ...forwardHeaders,
                  host: 'family-health-assistant-production-9491b214.up.railway.app',
                },
              },
              (cloudRes) => {
                res.writeHead(cloudRes.statusCode || 500, cloudRes.headers);
                cloudRes.pipe(res);
              }
            );
            cloudReq.on('error', (err) => {
              if (!res.headersSent) {
                res.writeHead(502, { 'Content-Type': 'application/json' });
              }
              res.end(JSON.stringify({ message: 'Không thể kết nối máy chủ API.', error: err.message }));
            });
            if (bodyBuffer.length > 0) cloudReq.write(bodyBuffer);
            cloudReq.end();
          };

          const tryLocalPort = (port, onFail) => {
            const localReq = http.request(
              {
                hostname: '127.0.0.1',
                port,
                path: req.url,
                method: req.method,
                headers: {
                  ...forwardHeaders,
                  host: `127.0.0.1:${port}`,
                },
              },
              (localRes) => {
                res.writeHead(localRes.statusCode || 200, localRes.headers);
                localRes.pipe(res);
              }
            );

            localReq.on('error', (err) => {
              if (err && err.code === 'ECONNREFUSED') {
                onFail();
              } else if (!res.headersSent) {
                res.writeHead(502, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ message: 'Lỗi kết nối với máy chủ Backend cục bộ.', error: err.message }));
              }
            });

            if (bodyBuffer.length > 0) localReq.write(bodyBuffer);
            localReq.end();
          };

          tryLocalPort(5001, proxyToCloud);
        });
        return;
      }

      return baseMiddleware(req, res, next);
    };
  },
};

module.exports = config;

