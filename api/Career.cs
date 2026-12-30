using Npgsql;
using System.Text.Json;

record CareerUpdate(Guid Revision, Dictionary<string,string> Values);

static class Career
{
    record Quote(DateOnly Day,string Currency,int Base,int Bonus,int Signing,int Equity,int Benefits,int Vacation,string Vesting);
    record Offer(string Employer, string Role, string Currency, int Base, int Bonus, int Equity, int Benefits, int Signing, int Vacation, string Notes, string Decision="Pending", DateOnly? ReplyBy=null, DateOnly? Start=null, string Location="", string Negotiation="", string Vesting="", Guid? ApplicationId=null, string Commute="",string Visa="",string Probation="",string[]? Checklist=null,Quote[]? Quotes=null);
    record SavedAnswer(string Question,string Answer,Dictionary<Guid,string> Uses);
    record Research(string Company, string Role, Guid? ApplicationId, string Category, string Name, string Url, string Quote, string Note, DateOnly Checked, DateOnly? Published, bool Confirmed);
    record Interaction(DateOnly Day,string Stage,string Note);
    record Relationship(string Company,string Name,string Role,Guid ApplicationId,DateOnly? Next,Interaction[] History);
    record Story(string Question,string Situation,string Task,string Action,string Result,string Skill);
    record Contact(string Name, string Channel, string Referral, DateOnly? Last=null, DateOnly? Next=null, Guid? ApplicationId=null);
    record Company(string CompanyName, string Notes, Contact[] Contacts, string Aliases="");
    static bool Text(string? s, int max) => s != null && s.Length <= max && !s.Contains('\0');
    static bool Required(string? s, int max) => Text(s, max) && !string.IsNullOrWhiteSpace(s);
    static bool Records<T>(Dictionary<string,string> fields, Func<T,bool> check)
    {
        if (fields.Count > 50) return false;
        try
        {
            return fields.All(p => Guid.TryParseExact(p.Key, "D", out _) && p.Value.Length <= (typeof(T)==typeof(SavedAnswer)?300000:typeof(T)==typeof(Offer)?20000:12000) &&
                JsonSerializer.Deserialize<T>(p.Value, JsonSerializerOptions.Web) is T value && check(value));
        }
        catch (JsonException) { return false; }
    }

    static bool Valid(string section, Dictionary<string,string> fields)
    {
        if (fields == null || fields.Any(p => p.Value == null || p.Value.Contains('\0'))) return false;
        return section switch
        {
            "offers" => Records<Offer>(fields, o => Required(o.Employer,120) && Required(o.Role,150) &&
                Text(o.Commute,200)&&Text(o.Visa,200)&&Text(o.Probation,200)&&
                (o.Checklist==null || o.Checklist.Length<=5&&o.Checklist.All(s=>Required(s,80))) &&
                (o.Quotes==null || o.Quotes.Length<=20&&o.Quotes.All(q=>q!=null && q.Day!=default && q.Currency is "CAD" or "USD" or "EUR" or "GBP" && q.Base>0 &&
                 q.Vacation is >=0 and <=365 && Text(q.Vesting,300) && new[]{q.Base,q.Bonus,q.Signing,q.Equity,q.Benefits}.All(x=>x is >=0 and <=100000000))) &&
                o.Decision is "Pending" or "Negotiating" or "Accepted" or "Declined" && Text(o.Location,150) && Text(o.Negotiation,1000) && Text(o.Vesting,300) && o.ReplyBy!=DateOnly.MinValue && o.Start!=DateOnly.MinValue &&
                o.Currency is "CAD" or "USD" or "EUR" or "GBP" && o.Vacation is >= 0 and <= 365 &&
                o.Base > 0 && new[] { o.Base, o.Bonus, o.Equity, o.Benefits, o.Signing }.All(v => v is >= 0 and <= 100000000) && Text(o.Notes,1000)),
            "companies" => Records<Company>(fields, c => Required(c.CompanyName, 120) && Text(c.Notes, 1000) &&
                Text(c.Aliases,500) && c.Contacts is { Length: <= 10 } && c.Contacts.All(x => x != null && Required(x.Name, 100) &&
                x.Last!=DateOnly.MinValue && x.Next!=DateOnly.MinValue && !(x.Next<x.Last) && Text(x.Channel, 200) && x.Referral is "None" or "Requested" or "Referred" or "Declined")),
            "answers" => Records<SavedAnswer>(fields, a => Required(a.Question,40000) && Required(a.Answer,1200) &&
                a.Uses is { Count: <= 1000 } && a.Uses.Values.All(kind => kind is "resume" or "letter" or "both")),
            "network" => Records<Relationship>(fields, r => Required(r.Company,120) && Required(r.Name,100) &&
                Required(r.Role,160) && r.ApplicationId != Guid.Empty && r.Next!=DateOnly.MinValue &&
                r.History is {Length: >0 and <=30} && r.History.All(h=>h!=null && h.Day!=default && Text(h.Note,240) &&
                    h.Stage is "Connection requested" or "Connected" or "Message sent" or "Referral requested" or "Referred" or "Reply received" or "Conversation" or "Follow-up sent" or "Do not contact") &&
                r.History.Select(h=>h.Day).SequenceEqual(r.History.Select(h=>h.Day).Order()) &&
                !(r.Next<r.History.Last().Day) && (r.History.Last().Stage!="Do not contact"||r.Next==null)),
            "research" => Records<Research>(fields, r => Required(r.Company,120) && Text(r.Role,160) &&
                Text(r.Name,100) && Required(r.Url,1200) && Uri.TryCreate(r.Url,UriKind.Absolute,out var url) &&
                url.Scheme == Uri.UriSchemeHttps && url.UserInfo.Length == 0 && url.Host.Contains('.') &&
                Required(r.Quote,600) && Text(r.Note,700) && r.Checked!=default && r.Published!=DateOnly.MinValue && !(r.Published>r.Checked) &&
                r.Confirmed==(r.Category=="Hiring manager") && (r.Category switch {
                    "Hiring manager" => r.ApplicationId.HasValue && Required(r.Role,160) && Required(r.Name,100) &&
                        r.Quote.Contains(r.Name,StringComparison.OrdinalIgnoreCase) && r.Quote.Contains("hiring manager",StringComparison.OrdinalIgnoreCase),
                    "Possible team lead" or "Recruiter" => Required(r.Name,100) && r.Quote.Contains(r.Name,StringComparison.OrdinalIgnoreCase),
                    "Company overview" or "Recent news" or "Interview preparation" => r.Name.Length==0,
                    _ => false
                })),
            "stories" => Records<Story>(fields, q=>Required(q.Question,300) && Text(q.Skill,100) && Text(q.Situation,750) && Text(q.Task,750) && Text(q.Action,750) && Text(q.Result,750)),
            "feedback" => fields.Count <= 500 && fields.All(p => p.Key.Length is > 0 and <= 4096 && p.Value is "hidden" or "favorite" or "Wrong seniority" or "Wrong role" or "Wrong skills"),
            "jobRanking" => fields.Count == 1 && fields.TryGetValue("enabled", out var enabled) && enabled is "yes" or "no",
            "personalization" => fields.Count==1 && fields.TryGetValue("mode",out var mode) && mode is "Off" or "Light" or "Standard",
            "goals" => fields.Count == 2 && fields.All(p => (p.Key is "applications" or "messages") &&
                int.TryParse(p.Value, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var target) &&
                target is >= 1 and <= 100),
            "learning" => fields.Count <= 80 && fields.All(p => p.Key.Length is > 0 and <= 80 && p.Value is "Planned" or "Practicing" or "Completed"),
            "profile" => fields.All(p => p.Key switch {
                "name" or "target" or "location" => p.Value.Length <= 120,
                "experience" => p.Value.Length <= 5000,
                "skills" => p.Value.Length <= 1500,
                _ => false
            }),
            _ => false
        };
    }

    public static void MapCareer(this WebApplication app)
    {
        var group = app.MapGroup("/api/v1/career");
        group.MapGet("/", async (Workspace workspace, CancellationToken ct) =>
        {
            var data = new Dictionary<string,CareerUpdate>();
            await using var cmd = workspace.Db.CreateCommand("SELECT section,revision,body FROM shortlist.career");
            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
                data[reader.GetString(0)] = new(reader.GetGuid(1), JsonSerializer.Deserialize<Dictionary<string,string>>(workspace.Open(reader.GetString(2)))!);
            return Results.Ok(data);
        });
        group.MapPut("/{section}", async (string section, CareerUpdate input, Workspace workspace, CancellationToken ct) =>
        {
            if (!Valid(section, input.Values)) return Results.BadRequest();
            await using var cmd = workspace.Db.CreateCommand(input.Revision == Guid.Empty
                ? "INSERT INTO shortlist.career VALUES ($1,gen_random_uuid(),$2) ON CONFLICT DO NOTHING RETURNING revision"
                : "UPDATE shortlist.career SET revision=gen_random_uuid(),body=$2 WHERE section=$1 AND revision=$3 RETURNING revision");
            cmd.Parameters.AddWithValue(section);
            cmd.Parameters.AddWithValue(workspace.Seal(JsonSerializer.Serialize(input.Values)));
            if (input.Revision != Guid.Empty) cmd.Parameters.AddWithValue(input.Revision);
            var revision = await cmd.ExecuteScalarAsync(ct);
            if (revision == null) return Results.Conflict();
            return Results.Ok(new {revision});
        });
    }
}
