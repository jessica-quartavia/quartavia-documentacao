import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

export type PdfSection =
  | { title: string; type: "text"; body: string }
  | { title: string; type: "list" | "flow"; items: string[] };

export type PdfModel = {
  filename: string;
  title: string;
  meta: Array<{ label: string; value: string }>;
  sections: PdfSection[];
  exportedAtLabel: string;
  footer: string;
};

const colors = {
  page: "#FFFFFF",
  ink: "#171717",
  muted: "#525252",
  subtle: "#737373",
  line: "#E5E5E5",
  header: "#0D0D0D",
  headerText: "#F5F5F5",
  orange: "#F47920",
  chip: "#FAFAFA",
};

const styles = StyleSheet.create({
  page: {
    backgroundColor: colors.page,
    color: colors.ink,
    fontFamily: "Helvetica",
    fontSize: 10,
    lineHeight: 1.5,
    paddingTop: 48,
    paddingBottom: 56,
    paddingHorizontal: 48,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: colors.header,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  markText: {
    color: colors.orange,
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.6,
  },
  headerCopy: {
    flexGrow: 1,
  },
  kicker: {
    color: colors.subtle,
    fontSize: 8,
    letterSpacing: 1.2,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  brand: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    color: colors.ink,
  },
  title: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    lineHeight: 1.25,
    marginBottom: 14,
  },
  metaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 8,
  },
  metaItem: {
    width: "50%",
    marginBottom: 8,
    paddingRight: 12,
  },
  metaLabel: {
    color: colors.subtle,
    fontSize: 8,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 10,
    color: colors.ink,
  },
  section: {
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginBottom: 6,
    color: colors.ink,
  },
  paragraph: {
    fontSize: 10,
    color: colors.muted,
    lineHeight: 1.55,
  },
  listItem: {
    marginBottom: 5,
    padding: 8,
    backgroundColor: colors.chip,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
  },
  flow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  flowChip: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.chip,
    marginRight: 4,
    marginBottom: 6,
  },
  arrow: {
    color: colors.subtle,
    marginRight: 4,
    marginBottom: 6,
  },
  footer: {
    position: "absolute",
    left: 48,
    right: 48,
    bottom: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    color: colors.subtle,
    fontSize: 8,
  },
});

export function AutomationPdfDocument({ model }: { model: PdfModel }) {
  return (
    <Document title={model.title} author="QuartaVia" subject="Documentação de Automação">
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.header} fixed>
          <View style={styles.mark}>
            <Text style={styles.markText}>QV</Text>
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.kicker}>QuartaVia</Text>
            <Text style={styles.brand}>Documentação de Automação</Text>
          </View>
        </View>

        <Text style={styles.title}>{model.title}</Text>

        <View style={styles.metaGrid}>
          {model.meta.map((item) => (
            <View key={item.label} style={styles.metaItem} wrap={false}>
              <Text style={styles.metaLabel}>{item.label}</Text>
              <Text style={styles.metaValue}>{item.value}</Text>
            </View>
          ))}
        </View>

        {model.sections.map((section) => (
          <View key={section.title} style={styles.section} minPresenceAhead={48}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.type === "text" ? <Text style={styles.paragraph}>{section.body}</Text> : null}
            {section.type === "list"
              ? section.items.map((entry) => (
                  <View key={entry} style={styles.listItem} wrap={false}>
                    <Text style={styles.paragraph}>{entry}</Text>
                  </View>
                ))
              : null}
            {section.type === "flow" ? (
              <View style={styles.flow}>
                {section.items.map((entry, index) => (
                  <View key={`${entry}-${index}`} style={{ flexDirection: "row", alignItems: "center" }}>
                    {index > 0 ? <Text style={styles.arrow}>→</Text> : null}
                    <View style={styles.flowChip}>
                      <Text>{entry}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))}

        <View style={styles.footer} fixed>
          <Text>{model.footer}</Text>
          <Text>Data da exportação: {model.exportedAtLabel}</Text>
        </View>
      </Page>
    </Document>
  );
}
