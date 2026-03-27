FROM node:22-alpine

WORKDIR /app

COPY package.json /app/
RUN npm install

COPY . /app

ENV NEXT_TELEMETRY_DISABLED=1

EXPOSE 3000

CMD ["npm", "run", "dev", "--", "-p", "3000", "-H", "0.0.0.0"]
