FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY contract.json ./
COPY api/Board.cs api/PostingUrl.cs api/
COPY tests/migration/*.cs tests/migration/*.csproj tests/migration/*.sql tests/migration/
RUN dotnet publish tests/migration -c Release -o /out

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /out .
USER app
CMD ["sh", "-c", "dotnet Rehearsal.dll seed && dotnet Rehearsal.dll verify"]
