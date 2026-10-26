# The gateway image, used by BOTH the API and the worker (technical debt DEP-5).
#
# ARCH-1 made those two separate processes out of one codebase, so they are one
# image with two commands rather than two images. Building them separately would
# let their dependencies drift while their source stayed shared, which is the
# opposite of what ARCH-1 established. The command is set per service in
# docker-compose.yml:
#
#   api     node src/server.js   -> Express only
#   worker  node src/worker.js   -> BullMQ workers only
#
# Debian slim rather than Alpine: `argon2` is a native module and publishes
# prebuilt binaries for glibc but not for musl, so Alpine would need a full C
# toolchain in the image to compile it.
FROM node:20-slim

ENV NODE_ENV=production

WORKDIR /app

# Dependencies first, so a source change does not reinstall them. `npm ci`
# installs exactly what package-lock.json pins, which is what makes the build
# reproducible; `--omit=dev` leaves nodemon behind.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src

# The upload directory is a mount point for a named volume shared with the
# worker. It is created here so the path exists even when nothing is mounted.
RUN mkdir -p /app/uploads

# Drop root. The node image ships an unprivileged `node` user; the upload
# directory has to be writable by it because this process stores every upload.
RUN chown -R node:node /app/uploads
USER node

EXPOSE 5000

# Overridden by docker-compose.yml for the worker. The default is the API, so a
# bare `docker run` of this image behaves the way the image name suggests.
CMD ["node", "src/server.js"]
