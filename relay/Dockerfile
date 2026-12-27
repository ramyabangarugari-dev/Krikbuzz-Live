FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts --omit=dev
COPY *.mjs ./
USER node
CMD ["node","gateway.mjs"]
