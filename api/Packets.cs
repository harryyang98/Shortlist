using Npgsql;
using NpgsqlTypes;
using System.Text.Json;

static class Packets
{
    public static async Task<bool> Capture(NpgsqlConnection db, Workspace workspace, Guid id, bool explicitCopy, CancellationToken ct, Guid? letterId=null)
    {
        await using var cmd = new NpgsqlCommand("""
            SELECT a.version,c.name,a.role,a.url,a.jd,a.channel,a.reference_code,a.referral,a.submitted_on,
                r.id,r.name,r.version,r.body,l.id,l.name,l.version,l.body,a.notes
            FROM shortlist.applications a JOIN shortlist.companies c ON c.id=a.company_id
            LEFT JOIN shortlist.resumes r ON r.id=a.resume_id
            LEFT JOIN LATERAL (SELECT * FROM shortlist.letters WHERE application_id=a.id AND id=$3) l ON true
            WHERE a.id=$1 AND ($2 OR NOT EXISTS (SELECT 1 FROM shortlist.packets WHERE application_id=a.id))
            """, db);
        cmd.Parameters.AddWithValue(id);
        cmd.Parameters.AddWithValue(explicitCopy);
        cmd.Parameters.AddWithValue(NpgsqlDbType.Uuid,(object?)letterId??DBNull.Value);
        await using var reader=await cmd.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return true;
        if(letterId.HasValue && reader.IsDBNull(13))return false;
        var version=reader.GetInt64(0);
        string? Label(int i) => reader.IsDBNull(i)?null:reader.GetString(i+1)+" · v"+reader.GetInt32(i+2);
        var metadata=JsonSerializer.Serialize(new {company=reader.GetString(1),role=reader.GetString(2),channel=reader.GetString(5),
            resume=Label(9),letter=Label(13),resumeId=reader.IsDBNull(9)?(Guid?)null:reader.GetGuid(9)});
        var contents=workspace.Seal(JsonSerializer.Serialize(new {
            applicationId=id,version,letterId,postingNotes=reader.GetString(17),company=reader.GetString(1),role=reader.GetString(2),url=reader.GetString(3),posting=reader.GetString(4),
            channel=reader.GetString(5),confirmation=reader.GetString(6),referral=reader.GetString(7),
            submitted=reader.IsDBNull(8)?(DateOnly?)null:reader.GetFieldValue<DateOnly>(8),
            resume=Label(9),letter=Label(13),resumeText=reader.IsDBNull(12)?null:workspace.Open(reader.GetString(12)),
            letterText=reader.IsDBNull(16)?null:workspace.Open(reader.GetString(16))
        }));
        await reader.CloseAsync();
        await using var add=new NpgsqlCommand("INSERT INTO shortlist.packets(application_id,version,metadata,contents) VALUES ($1,$2,$3,$4)",db);
        add.Parameters.AddWithValue(id);
        add.Parameters.AddWithValue(version);
        add.Parameters.AddWithValue(NpgsqlDbType.Jsonb,metadata);
        add.Parameters.AddWithValue(contents);
        await add.ExecuteNonQueryAsync(ct);
        return true;
    }

    public static void MapPackets(this WebApplication app)
    {
        app.MapGet("/api/v1/applications/{id:guid}/packets/{version:long}", async (Guid id,long version,Workspace workspace,CancellationToken ct)=>{
            await using var cmd=workspace.Db.CreateCommand("SELECT contents FROM shortlist.packets WHERE application_id=$1 AND version=$2");
            cmd.Parameters.AddWithValue(id);
            cmd.Parameters.AddWithValue(version);
            if(await cmd.ExecuteScalarAsync(ct) is not string body)return Results.NotFound();
            return Results.Text(workspace.Open(body),"application/json");
        });
    }
}
