FROM node:24-alpine AS ui
WORKDIR /src
COPY package.json dashboard.tsx ./
RUN npm install --no-audit --no-fund
COPY web web
RUN npm run build && sed -i 's|<head>|<head><meta name="dashboard" content="react">|' web/index.html

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY api api
RUN dotnet publish api -p:Postgres=true -c Release -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app/api
COPY --from=build /out .
COPY --from=ui /src/web /app/web
USER app
ENTRYPOINT ["dotnet","Shortlist.dll"]

