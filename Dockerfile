FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./
RUN npm ci --omit=dev

COPY api ./api
COPY database ./database
COPY docs ./docs
COPY public ./public
COPY scripts ./scripts
COPY src ./src

RUN mkdir -p /app/storage/documents /app/backups

EXPOSE 4000

CMD ["npm", "start"]

