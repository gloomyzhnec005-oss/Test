# Debian (а не Alpine): на Alpine внутренняя сеть Railway (postgres.railway.internal) не находится без доп. настройки
FROM node:20-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
EXPOSE 3000
# node — напрямую, без npm: иначе сигнал остановки (SIGTERM) от Railway получал npm/sh, а не игра, и она не успевала
# дописать данные в базу («npm error signal SIGTERM» в журнале, 13.12)
CMD ["node", "server/boot.js"]
