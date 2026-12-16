FROM node:26-alpine AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build
# Rasterize the existing brand icon for iOS and Android home screens.
RUN apk add --no-cache librsvg-tools && \
    rsvg-convert --width 180 --height 180 --keep-aspect-ratio --background-color white --page-width 180 --page-height 180 --left 7 --top 0 public/nexus-workspace-icon.svg -o dist/nexus-touch-icon.png && \
    rsvg-convert --width 192 --height 192 --keep-aspect-ratio --background-color white --page-width 192 --page-height 192 --left 7 --top 0 public/nexus-workspace-icon.svg -o dist/nexus-icon-192.png && \
    rsvg-convert --width 512 --height 512 --keep-aspect-ratio --background-color white --page-width 512 --page-height 512 --left 20 --top 0 public/nexus-workspace-icon.svg -o dist/nexus-icon-512.png

FROM golang:1.27-alpine AS backend
WORKDIR /src
COPY go.mod ./
COPY backend ./backend
RUN go mod tidy && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /novanexus ./backend

FROM alpine:3.24
RUN addgroup -S nova && adduser -S -G nova nova && apk add --no-cache ca-certificates
WORKDIR /app
COPY --from=frontend /app/dist ./dist
# The Vite build may preserve restrictive 0600 permissions on tracked SVG files.
# The server runs as nova, not root: permit read/traverse without granting write.
RUN chmod -R a+rX /app/dist
COPY --from=backend /novanexus /usr/local/bin/novanexus
ENV NODE_ENV=production PORT=3000
USER nova
EXPOSE 3000
ENTRYPOINT ["/usr/local/bin/novanexus"]
