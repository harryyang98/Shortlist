FROM node:24-alpine AS ui
WORKDIR /src
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY contract.json tsconfig.json build.mjs ./
COPY client client
COPY local-ai/analysis.ts local-ai/letter.ts ./local-ai/
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY api/Shortlist.csproj api/
RUN dotnet restore api
COPY contract.json ./
COPY api api
COPY --from=ui /src/api/wwwroot api/wwwroot
RUN dotnet publish api --no-restore -c Release -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out .
USER app
ENTRYPOINT ["dotnet","Shortlist.dll"]
