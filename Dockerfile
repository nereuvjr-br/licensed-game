FROM node:24-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
RUN mkdir data && chown node:node data
USER node
ENV NODE_ENV=production PORT=3000
VOLUME /app/data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/api/ranking >/dev/null || exit 1
CMD ["node", "server.js"]
