import path from "node:path";
import { Circle, Defs, Document, Font, Image, LinearGradient, Page, Path, renderToBuffer, Stop, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";
import { APP_NAME, LOGO } from "@/assets/logo";
import { eq } from "drizzle-orm";
import { computeTotals, getMinutes, type CraDay, type CraLine } from "@/domain/cra";
import { capitalize, dayOfMonth, formatDate, formatDateTime, formatMonth, formatNumber, isoWeek, startOfWeek, weekday, WEEKDAYS_LETTER } from "@/domain/dates";
import type { ReactNode } from "react";
import { db, type Db } from "../db";
import { client, file, mission } from "../db/schema";
import type { CraSheet } from "../services/cra";
import { getCompany } from "../services/settings";

const font = (name: string) => path.join(process.cwd(), "src", "assets", "fonts", name);
Font.register({
  family: "Manrope",
  fonts: [
    { src: font("manrope-latin-400-normal.woff"), fontWeight: 400 },
    { src: font("manrope-latin-600-normal.woff"), fontWeight: 600 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

/** Les trois formes en dégradé du symbole, dans l'ordre où elles se tracent. */
const MARK = [
  { key: "logo-a", shape: LOGO.first, stops: LOGO.tones.color.first },
  { key: "logo-b", shape: LOGO.second, stops: LOGO.tones.color.second },
  { key: "logo-c", shape: LOGO.shared, stops: LOGO.tones.color.shared },
];

const INK = "#003d3d";
const COAL = "#0f5757";
const MUTED = "#5c5c5c";
const LINE = "#e5e5e5";
const SAND = "#f8f4f1";
const SALMON = "#ffa37b";
const WORK = "#0a7a5e";
const ROSE = "#f9e7e7";
const DANGER = "#c11111";
const WHITE = "#ffffff";
/** Largeur d'un jour et espace qui détache deux semaines. */
const DAY = 17.5;
const GAP = 5;

const s = StyleSheet.create({
  page: { padding: 28, paddingBottom: 44, fontFamily: "Manrope", fontSize: 8, color: INK },
  row: { flexDirection: "row" },
  title: { fontFamily: "Manrope", fontWeight: 600, letterSpacing: -0.3 },
  muted: { color: MUTED },
  bold: { fontWeight: 600 },
  cell: { width: DAY, alignItems: "center", justifyContent: "center" },
  labelCell: { width: 168, paddingHorizontal: 6, justifyContent: "center" },
  totalCell: { minWidth: 44, flexGrow: 1, alignItems: "flex-end", justifyContent: "center", paddingRight: 6 },
  gridRow: { flexDirection: "row", borderBottomWidth: 0.75, borderColor: LINE, minHeight: 24 },
  dayNumber: { width: 12, height: 12, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  todo: { width: 14.5, height: 16, borderRadius: 3, borderWidth: 0.75, borderColor: MUTED, borderStyle: "dashed" },
  box: { flex: 1, borderWidth: 0.75, borderColor: LINE, borderRadius: 6, padding: 10, minHeight: 74 },
});


function Info({ label, children }: { label: string; children: string }) {
  return (
    <View style={{ marginRight: 28, maxWidth: 240 }}>
      <Text style={[s.muted, { marginBottom: 2 }]}>{label}</Text>
      <Text style={[s.bold, { fontSize: 9 }]}>{children}</Text>
    </View>
  );
}

/** Entrée de légende. */
function Key({ color, dashed, children }: { color?: string; dashed?: boolean; children: string }) {
  return (
    <View style={[s.row, { alignItems: "center", marginLeft: 14 }]}>
      <View
        style={[
          { width: 8, height: 8, borderRadius: 2, marginRight: 4 },
          dashed ? { borderWidth: 0.75, borderColor: MUTED, borderStyle: "dashed" } : { backgroundColor: color },
        ]}
      />
      <Text style={[s.muted, { fontSize: 7 }]}>{children}</Text>
    </View>
  );
}

/**
 * Case d'un jour : un bloc plein pour une journée, rempli à mi-hauteur et marqué « ½ » pour une demie.
 * En heures, le bloc est plein et porte le nombre d'heures.
 */
function Block({ ratio, text, color, on }: { ratio: number; text: string | null; color: string; on: string }) {
  const solid = ratio >= 1 || ratio > 0.5;
  return (
    <View
      style={{
        width: 14.5, height: 16, borderRadius: 3, overflow: "hidden", alignItems: "center",
        justifyContent: solid ? "center" : "flex-start",
        backgroundColor: solid ? color : WHITE, borderWidth: solid ? 0 : 0.75, borderColor: color,
      }}
    >
      {solid ? null : <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 16 * ratio, backgroundColor: color }} />}
      {text ? <Text style={{ fontSize: 6.5, fontWeight: 600, color: solid ? on : INK }}>{text}</Text> : null}
    </View>
  );
}

interface DocProps {
  sheet: CraSheet;
  lines: CraLine[];
  company: Awaited<ReturnType<typeof getCompany>>;
  logo: { data: Buffer; format: "png" | "jpg" } | null;
  recipient: { name: string; address: string | null; orders: string[] } | null;
}

function CraDocument({ sheet, lines, company, logo, recipient }: DocProps) {
  const totals = computeTotals(sheet.entries, lines, sheet.days, sheet.notes, sheet.dayMinutes);
  const hours = sheet.unit === "hour";
  const notes = recipient ? [] : Object.entries(sheet.notes).sort(([a], [b]) => a.localeCompare(b));
  const approved = sheet.status === "approved";
  const weeks = [...Map.groupBy(sheet.days, (d) => startOfWeek(d.date)).values()];
  /** Jour où l'on ne travaille pas : week-end, férié, ou jour hors du temps de travail de la personne. */
  const rest = (d: CraDay) => d.weekend || d.holiday !== null || d.expected === 0;
  /** Jours ouvrés restés vides : signalés tant que le document est provisoire, jamais sur la version d'un client. */
  const pending = new Set(recipient || approved ? [] : totals.missing);
  const workedOn = (d: CraDay) => lines.reduce((n, l) => n + getMinutes(sheet.entries, l.key, d.date), 0);
  const mark = (minutes: number, color: string, on: string) => {
    const ratio = minutes / sheet.dayMinutes;
    return <Block ratio={hours ? 1 : ratio} text={hours ? formatNumber(minutes / 60) : ratio === 1 ? null : ratio === 0.5 ? "½" : formatNumber(ratio)} color={color} on={on} />;
  };
  /** Une cellule par jour ; chaque semaine est détachée de la précédente, les jours non travaillés forment une bande. */
  const perDay = (render: (d: CraDay) => ReactNode, padding = 0) =>
    weeks.map((week, w) => (
      <View key={week[0]!.date} style={[s.row, { marginLeft: w ? GAP : 0 }]}>
        {week.map((d) => (
          <View key={d.date} style={[s.cell, { paddingVertical: padding }, rest(d) ? { backgroundColor: LINE } : {}]}>{render(d)}</View>
        ))}
      </View>
    ));
  /** Une cellule par semaine, sur toute sa largeur. */
  const perWeek = (render: (week: CraDay[]) => ReactNode, style: { borderBottomWidth?: number; borderColor?: string; paddingBottom?: number; marginBottom?: number } = {}) =>
    weeks.map((week, w) => (
      <View key={week[0]!.date} style={[{ width: week.length * DAY, marginLeft: w ? GAP : 0, alignItems: "center" }, style]}>{render(week)}</View>
    ));

  return (
    <Document title={`CRA ${formatMonth(sheet.month)} ${sheet.userName}`} author={company.name} language="fr">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={[s.row, { justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18 }]}>
          <View>
            <Text style={[s.title, { fontSize: 22 }]}>Compte rendu d’activité</Text>
            <Text style={[s.title, { fontSize: 14, color: COAL, marginTop: 4 }]}>{capitalize(formatMonth(sheet.month))}</Text>
          </View>
          {logo ? (
            // eslint-disable-next-line jsx-a11y/alt-text
            <Image src={logo} style={{ height: 36, maxWidth: 160, objectFit: "contain" }} />
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Svg viewBox={LOGO.viewBox} style={{ height: 22, width: (22 * LOGO.width) / LOGO.height, marginRight: 7 }}>
                <Defs>
                  {MARK.map(({ key, shape, stops }) => (
                    <LinearGradient key={key} id={key} gradientUnits="userSpaceOnUse" x1={shape.from} y1={0} x2={shape.to} y2={0}>
                      <Stop offset={0} stopColor={stops[0]} />
                      <Stop offset={1} stopColor={stops[1]} />
                    </LinearGradient>
                  ))}
                </Defs>
                {MARK.map(({ key, shape }) => <Path key={key} d={shape.body} fill={`url(#${key})`} />)}
                <Path d={LOGO.ring} fill={LOGO.tones.color.ring} />
                <Circle {...LOGO.first.head} fill={LOGO.tones.color.firstHead} />
                <Circle {...LOGO.second.head} fill={LOGO.tones.color.secondHead} />
              </Svg>
              <Text style={[s.title, { fontSize: 15 }]}>{APP_NAME}</Text>
            </View>
          )}
        </View>

        <View style={[s.row, { marginBottom: 14 }]}>
          <Info label="Intervenant">{sheet.userName}</Info>
          {sheet.jobTitle ? <Info label="Fonction">{sheet.jobTitle}</Info> : null}
          {recipient ? <Info label="Client">{recipient.name}</Info> : null}
          {recipient?.orders.length ? <Info label="Bon de commande">{recipient.orders.join(", ")}</Info> : null}
          <Info label="État">
            {approved && sheet.approvedAt ? `Validé le ${formatDateTime(sheet.approvedAt)}` : "Document provisoire, non validé"}
          </Info>
        </View>

        <View style={[s.row, { justifyContent: "space-between", alignItems: "flex-end", marginBottom: 8 }]}>
          <View style={[s.row, { alignItems: "flex-end" }]}>
            <Text style={[s.bold, { fontSize: 10 }]}>Temps du mois</Text>
            <Text style={[s.muted, { marginLeft: 6, marginBottom: 1 }]}>{hours ? "en heures" : "en jours"}</Text>
          </View>
          <View style={s.row}>
            <Key color={WORK}>Travaillé</Key>
            {!recipient && totals.absent > 0 ? <Key color={SALMON}>Absence</Key> : null}
            <Key color={LINE}>Non travaillé</Key>
            {pending.size ? <Key dashed>À compléter</Key> : null}
          </View>
        </View>

        <View>
          <View style={s.row}>
            <View style={s.labelCell} />
            {perWeek(
              (week) => (
                <Text style={[s.muted, { fontSize: 6.5, fontWeight: 600 }]}>
                  {week.length > 2 ? `Sem. ${isoWeek(week[0]!.date)}` : String(isoWeek(week[0]!.date))}
                </Text>
              ),
              { borderBottomWidth: 1.5, borderColor: LINE, paddingBottom: 2, marginBottom: 3 },
            )}
          </View>

          <View style={s.gridRow}>
            <View style={[s.labelCell, { justifyContent: "flex-end", paddingBottom: 4 }]}>
              <Text style={s.muted}>{hours ? "Heures" : "Missions"}</Text>
            </View>
            {perDay((d) => {
              const todo = pending.has(d.date);
              return (
                <>
                  <Text style={[s.muted, { fontSize: 6, marginBottom: 1 }]}>{WEEKDAYS_LETTER[weekday(d.date)]}</Text>
                  <View style={[s.dayNumber, todo ? { backgroundColor: ROSE } : {}]}>
                    <Text style={[s.bold, todo ? { color: DANGER } : rest(d) ? s.muted : {}]}>{dayOfMonth(d.date)}</Text>
                  </View>
                </>
              );
            }, 3)}
            <View style={[s.totalCell, { justifyContent: "flex-end", paddingBottom: 4 }]}>
              <Text style={s.muted}>Total</Text>
            </View>
          </View>

          {lines.map((line) => (
            <View key={line.key} style={s.gridRow} wrap={false}>
              <View style={[s.labelCell, { paddingVertical: 4 }]}>
                <Text style={s.bold}>{line.label}</Text>
                {recipient ? null : <Text style={[s.muted, { fontSize: 7 }]}>{line.context}</Text>}
              </View>
              {perDay((d) => {
                const m = getMinutes(sheet.entries, line.key, d.date);
                return m > 0 ? mark(m, WORK, WHITE) : pending.has(d.date) ? <View style={s.todo} /> : null;
              })}
              <View style={s.totalCell}>
                <Text style={[s.bold, { fontSize: 9 }]}>{formatNumber(totals.byLine[line.key] ?? 0)} j</Text>
              </View>
            </View>
          ))}

          {!recipient && totals.absent > 0 ? (
            <View style={s.gridRow} wrap={false}>
              <View style={[s.labelCell, { paddingVertical: 4 }]}>
                <Text style={s.bold}>Absences</Text>
                <Text style={[s.muted, { fontSize: 7 }]}>
                  {[...new Set(sheet.days.flatMap((d) => d.leaves.map((l) => l.label)))].join(", ")}
                </Text>
              </View>
              {perDay((d) => (d.leaveMinutes > 0 ? mark(d.leaveMinutes, SALMON, INK) : null))}
              <View style={s.totalCell}>
                <Text style={[s.bold, { fontSize: 9 }]}>{formatNumber(totals.absent)} j</Text>
              </View>
            </View>
          ) : null}

          <View style={[s.row, { minHeight: 24, alignItems: "center" }]} wrap={false}>
            <View style={s.labelCell}>
              <Text style={s.bold}>Total par semaine</Text>
            </View>
            {perWeek((week) => {
              const minutes = week.reduce((n, d) => n + workedOn(d) + (recipient ? 0 : d.leaveMinutes), 0);
              if (minutes) return <Text style={s.bold}>{hours ? `${formatNumber(minutes / 60)} h` : `${formatNumber(minutes / sheet.dayMinutes)} j`}</Text>;
              return week.some((d) => d.expected > 0) ? <Text style={s.muted}>–</Text> : null;
            })}
            <View style={s.totalCell}>
              <Text style={[s.bold, { fontSize: 9 }]}>{formatNumber(totals.worked + (recipient ? 0 : totals.absent))} j</Text>
            </View>
          </View>
        </View>

        <View style={[s.row, { marginTop: 14, marginBottom: 14, alignItems: "flex-end" }]} wrap={false}>
          <View style={{ marginRight: 28 }}>
            <Text style={s.muted}>{recipient ? "Total des jours réalisés" : "Jours travaillés"}</Text>
            <Text style={[s.title, { fontSize: 20 }]}>{formatNumber(totals.worked)}</Text>
          </View>
          {recipient ? null : (
            <>
              <Info label="Facturables">{`${formatNumber(totals.billable)} j`}</Info>
              <Info label="Internes">{`${formatNumber(totals.internal)} j`}</Info>
              <Info label="Absences">{`${formatNumber(totals.absent)} j`}</Info>
              <Info label="Jours ouvrés du mois">{`${formatNumber(totals.expected)} j`}</Info>
            </>
          )}
          {hours ? <Info label="Base">{`1 jour = ${formatNumber(sheet.dayMinutes / 60)} h`}</Info> : null}
        </View>

        {!recipient && totals.byClient.length ? (
          <Text style={{ marginBottom: 14 }}>
            {`Jours par client : ${totals.byClient.map((c) => `${c.name} ${formatNumber(c.days)} j`).join(", ")}`}
          </Text>
        ) : null}

        {notes.length || (!recipient && sheet.comment) ? (
          <View style={{ marginBottom: 14 }}>
            <Text style={[s.bold, { marginBottom: 4 }]}>Commentaires</Text>
            {sheet.comment ? <Text style={{ marginBottom: 3 }}>{sheet.comment}</Text> : null}
            {notes.map(([date, text]) => (
              <Text key={date} style={{ marginBottom: 2 }}>
                {formatDate(date)} : {text}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={s.row} wrap={false}>
          <View style={[s.box, { marginRight: 10 }]}>
            <Text style={s.muted}>L’intervenant</Text>
            {sheet.signedName && sheet.signedAt ? (
              <>
                <Text style={[s.title, { fontSize: 15, marginTop: 6 }]}>{sheet.signedName}</Text>
                <Text style={[s.muted, { marginTop: 4, fontSize: 7 }]}>Signé électroniquement le {formatDateTime(sheet.signedAt)}</Text>
              </>
            ) : (
              <Text style={[s.muted, { marginTop: 6 }]}>Non signé</Text>
            )}
          </View>
          <View style={[s.box, recipient ? { marginRight: 10 } : {}]}>
            <Text style={s.muted}>{company.name}</Text>
            {approved && sheet.approvedByName && sheet.approvedAt ? (
              <>
                <Text style={[s.title, { fontSize: 15, marginTop: 6 }]}>{sheet.approvedByName}</Text>
                <Text style={[s.muted, { marginTop: 4, fontSize: 7 }]}>Validé le {formatDateTime(sheet.approvedAt)}</Text>
              </>
            ) : (
              <Text style={[s.muted, { marginTop: 6 }]}>En attente de validation</Text>
            )}
          </View>
          {recipient ? (
            <View style={s.box}>
              <Text style={s.muted}>{recipient.name}</Text>
              <Text style={[s.muted, { marginTop: 4, fontSize: 7 }]}>Nom, date et signature</Text>
            </View>
          ) : null}
        </View>

        <View fixed style={[s.row, { position: "absolute", bottom: 20, left: 28, right: 28, justifyContent: "space-between" }]}>
          <Text style={[s.muted, { fontSize: 6.5, maxWidth: 680 }]}>
            {[company.name, company.address, company.siren && `SIREN ${company.siren}`, company.vatNumber && `TVA ${company.vatNumber}`, company.legalMentions]
              .filter(Boolean)
              .join(", ")}
          </Text>
          <Text style={[s.muted, { fontSize: 6.5 }]} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

/** PDF complet (interne), ou limité aux missions d'un client : ni absences, ni autres clients, ni TJM. */
export async function renderCraPdf(sheet: CraSheet, clientId: string | null, d: Db = db): Promise<Buffer> {
  const company = await getCompany(d);
  const used = sheet.lines.filter((l) => Object.keys(sheet.entries[l.key] ?? {}).length > 0);
  const lines = clientId ? used.filter((l) => l.clientId === clientId) : used;

  let recipient: DocProps["recipient"] = null;
  if (clientId) {
    const [c] = await d.select().from(client).where(eq(client.id, clientId));
    if (!c) throw new Error("Client introuvable.");
    const missions = await d.select().from(mission).where(eq(mission.clientId, clientId));
    const keys = new Set(lines.map((l) => l.key));
    recipient = {
      name: c.name,
      address: c.address,
      orders: missions.filter((m) => keys.has(`m:${m.id}`) && m.purchaseOrder).map((m) => m.purchaseOrder!),
    };
  }
  const [logo] = company.logoFileId ? await d.select().from(file).where(eq(file.id, company.logoFileId)) : [];
  return renderToBuffer(
    <CraDocument
      sheet={sheet}
      lines={lines}
      company={company}
      logo={logo ? { data: logo.data, format: logo.mime === "image/png" ? "png" : "jpg" } : null}
      recipient={recipient}
    />,
  );
}

export function craFileName(sheet: CraSheet, clientName: string | null): string {
  const clean = (v: string) =>
    v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  return ["CRA", sheet.month, clean(sheet.userName), clientName && clean(clientName)].filter(Boolean).join("_") + ".pdf";
}
