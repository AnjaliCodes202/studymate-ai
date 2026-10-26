# The frontend image: build with Vite, serve with nginx (technical debt DEP-5).
#
# Two stages, because the result is static files. Node is needed to produce them
# and has no reason to be in the running container.

# --- build ------------------------------------------------------------------
FROM node:20-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# FE-4: Vite inlines this at BUILD time, so it is a build argument rather than a
# runtime environment variable. A bundle cannot be repointed at another backend
# after it is built -- rebuild the image to change it.
#
# It is the address the BROWSER uses, which is not the address the containers use
# among themselves. The browser is outside the compose network, so this is a
# published host port, not the `api` service name.
ARG VITE_API_URL=http://localhost:5000/api
ENV VITE_API_URL=$VITE_API_URL
ARG VITE_GOOGLE_CLIENT_ID=437545190972-cie9i1i1ndi8qd0cl55adfb3ffrks672.apps.googleusercontent.com
ENV VITE_GOOGLE_CLIENT_ID=$VITE_GOOGLE_CLIENT_ID

RUN npm run build

# --- serve ------------------------------------------------------------------
FROM nginx:1.27-alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
