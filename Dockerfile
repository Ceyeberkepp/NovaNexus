FROM node:26-alpine AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
# Render the existing brand mark into opaque square mobile icons.
RUN apk add --no-cache imagemagick librsvg \
    && for size in 180 192 512; do \
         magick -background none public/nexus-workspace-icon.svg -resize "$((size * 85 / 100))x$((size * 85 / 100))" -background '#2B0746' -gravity center -alpha remove -alpha off -extent "${size}x${size}" "PNG24:public/nexus-icon-${size}.png" || exit 1; \
       done
RUN npm run build

FROM golang:1.27-alpine AS backend
WORKDIR /src
COPY go.mod ./
COPY backend ./backend
RUN go mod tidy && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /novanexus ./backend

FROM alpine:3.25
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
