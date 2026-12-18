// Standardwerte beim ersten Start. Alles davon lässt sich in der App unter
// „Einstellungen“ und „Vorlagen“ ändern; Änderungen werden lokal gespeichert.
window.DEFAULTS = {
  version: 1,
  settings: {
    firma: {
      name: "DJ Hendrix", inhaber: "", strasse: "Hoffmann-von-Fallersleben-Straße 4b",
      plz: "38442", ort: "Wolfsburg", email: "hendrix-booking@hotmail.com", telefon: "",
      web: "hendrix-dj.de", instagram: "dj_hendrix_vob", iban: "", bic: "", bank: "", steuernr: ""
    },
    kleinunternehmer: true,
    logo: "",
    anzahlungProzent: 30,
    anzahlungFaelligTage: 14,
    restFaelligTageVorher: 7,
    angebotGueltigTage: 14,
    verlaengerung: "nach Absprache",
    ollamaModel: "",
    katalog: [
      { id: "dj-hochzeit", name: "DJ-Paket Hochzeit (inkl. Ton- und Lichttechnik)", preis: null },
      { id: "dj-privat", name: "DJ-Paket Geburtstag / Privatfeier (inkl. Ton- und Lichttechnik)", preis: null },
      { id: "dj-firma", name: "DJ-Paket Firmenfeier (inkl. Ton- und Lichttechnik)", preis: null },
      { id: "trauung", name: "Beschallung freie Trauung / Sektempfang", preis: null },
      { id: "verlaengerung", name: "Verlängerungsstunde", preis: null },
      { id: "anfahrt", name: "Anfahrt (Pauschale)", preis: null },
      { id: "fb-digital", name: "Fotobox mit digitalen Bildern", preis: 200 },
      { id: "fb-druck", name: "Fotobox mit 300 Ausdrucken vor Ort", preis: 250 },
      { id: "fb-requisiten", name: "Requisiten und Hintergründe für die Fotobox", preis: 30 },
      { id: "fb-layout", name: "Individuelles Drucklayout (nach Absprache)", preis: null }
    ]
  },
  vorlagen: {
    whatsapp: [
      { name: "Erste Antwort auf Anfrage", text: "Hey {{vorname}}, vielen Dank für deine Anfrage für den {{event.datum}}! 🎶\nDer Termin ist bei mir aktuell noch frei. Damit ich dir ein passendes Angebot machen kann: Wo findet die Feier statt, mit wie vielen Gästen rechnet ihr und von wann bis wann soll ich spielen?\nLiebe Grüße\n{{firma.name}}" },
      { name: "Angebot verschickt", text: "Hey {{vorname}}, ich habe dir gerade das Angebot für euren {{event.typ}} am {{event.datum}} per E-Mail geschickt ({{firma.email}}). Schau es dir in Ruhe an, und wenn du Fragen hast, melde dich gerne jederzeit. 😊\nLiebe Grüße\n{{firma.name}}" },
      { name: "Vertrag verschickt", text: "Hey {{vorname}}, wie besprochen habe ich dir den Vertrag für den {{event.datum}} per E-Mail geschickt. Schick ihn mir bitte unterschrieben zurück. Mit Eingang der Anzahlung von {{anzahlung}} ist der Termin fest für euch reserviert. 🙌\nLiebe Grüße\n{{firma.name}}" },
      { name: "Vorgespräch vereinbaren", text: "Hey {{vorname}}, euer {{event.typ}} rückt näher! 🎉 Lass uns gerne ein Vorgespräch machen, damit ich eure Musikwünsche und den Ablauf kenne. Wann passt es dir in den nächsten Tagen?\nLiebe Grüße\n{{firma.name}}" },
      { name: "Erinnerung Anzahlung", text: "Hey {{vorname}}, kurze Erinnerung: Die Anzahlung von {{anzahlung}} für den {{event.datum}} ist bis zum {{anzahlung.faellig}} fällig. Danke dir! 🙏\nLiebe Grüße\n{{firma.name}}" },
      { name: "Erinnerung eine Woche vorher", text: "Hey {{vorname}}, in einer Woche ist es so weit! 🥳 Ich bin am {{event.datum}} ab ca. {{aufbau}} Uhr zum Aufbau in der Location {{event.location}}. Gibt es noch Änderungen beim Ablauf oder bei den Musikwünschen?\nLiebe Grüße\n{{firma.name}}" },
      { name: "Danke nach dem Event", text: "Hey {{vorname}}, vielen Dank, dass ich bei euch auflegen durfte! Es hat mir mega Spaß gemacht. ❤️ Wenn ihr zufrieden wart, freue ich mich riesig über eine kurze Bewertung oder eine Markierung auf Instagram @{{firma.instagram}}.\nLiebe Grüße\n{{firma.name}}" },
      { name: "Fotobox-Anfrage", text: "Hey {{vorname}}, danke für deine Anfrage zur Fotobox am {{event.datum}}! 📸\n• Digitale Bilder: 200 €\n• Mit 300 Ausdrucken vor Ort: 250 €\n• Requisiten und Hintergründe: +30 €\n• Individuelles Drucklayout: nach Absprache\nSag mir gerne, was davon für euch passt, dann schicke ich dir das Angebot.\nLiebe Grüße\n{{firma.name}}" }
    ],
    emailAngebot: { betreff: "Dein Angebot für den {{event.datum}} – {{firma.name}}", text: "Hallo {{vorname}},\n\nvielen Dank für deine Anfrage! Im Anhang findest du mein Angebot {{angebot.nr}} für euren {{event.typ}} am {{event.datum}}.\n\nDas Angebot ist gültig bis {{angebot.gueltig}}. Wenn alles passt, schicke ich dir im nächsten Schritt den Vertrag.\n\nLiebe Grüße\n{{firma.name}}\n{{firma.web}} · Instagram @{{firma.instagram}}" },
    emailVertrag: { betreff: "Dein DJ-Vertrag für den {{event.datum}} – {{firma.name}}", text: "Hallo {{vorname}},\n\nwie besprochen findest du im Anhang den Vertrag für euren {{event.typ}} am {{event.datum}}.\n\nBitte schick mir den Vertrag unterschrieben zurück (Foto oder Scan reicht). Die Anzahlung von {{anzahlung}} überweist du bitte bis zum {{anzahlung.faellig}}. Mit Eingang ist der Termin fest für euch reserviert.\n\nLiebe Grüße\n{{firma.name}}" },
    vertrag: "# DJ-Dienstleistungsvertrag\n\nzwischen\n**{{firma.name}}**, {{firma.adresse}}, nachfolgend „DJ“\n\nund\n**{{kunde.name}}**, {{kunde.adresse}}, nachfolgend „Auftraggeber“\n\n## § 1 Veranstaltung\n\nArt der Veranstaltung: {{event.typ}}\nDatum: {{event.datum}}\nSpielzeit: {{event.zeit}}\nOrt: {{event.location}}, {{event.adresse}}\nGäste (ca.): {{event.personen}}\nBesonderheiten: {{event.besonderheiten}}\n\n## § 2 Leistungen\n\n{{leistungen}}\n\nDer DJ gestaltet das Musikprogramm eigenverantwortlich und berücksichtigt dabei die im Vorgespräch besprochenen Wünsche des Auftraggebers.\n\n{{#fotobox}}\nFotobox: {{fotobox.text}}. Die Fotobox wird vom DJ auf- und abgebaut. Während der Veranstaltung steht sie in der Obhut des Auftraggebers. Bei mutwilliger Beschädigung durch Gäste haftet der Auftraggeber. Digitale Bilder werden innerhalb von 14 Tagen nach der Veranstaltung per Download-Link bereitgestellt und nach 90 Tagen gelöscht.\n{{/fotobox}}\n\n## § 3 Vergütung und Zahlung\n\nDie Gesamtvergütung beträgt **{{summe}}**. {{ust.hinweis}}\n\nEine Anzahlung von **{{anzahlung}}** ist bis zum {{anzahlung.faellig}} fällig. Erst mit Eingang der Anzahlung ist der Termin verbindlich reserviert. Der Restbetrag von **{{rest}}** ist bis zum {{rest.faellig}} zu überweisen.\n\nEine Verlängerung über die vereinbarte Spielzeit hinaus ist nur nach Absprache vor Ort möglich und wird mit {{verlaengerung}} je angefangener Stunde berechnet.\n\nBankverbindung: {{firma.bank}}\n\n## § 4 Pflichten des Auftraggebers\n\n- Zugang zur Location mindestens 2 Stunden vor Beginn für den Aufbau und direkt nach Ende für den Abbau.\n- Ein ebener, überdachter Platz für die DJ-Technik (ca. 3 × 2 m) mit zwei Stromanschlüssen (230 V) in der Nähe{{#fotobox}} sowie ein weiterer Platz mit Stromanschluss für die Fotobox{{/fotobox}}.\n- Ein kostenfreier Parkplatz nahe der Ladezone.\n- **Verpflegung:** Der Auftraggeber stellt dem DJ während der Veranstaltung kostenfrei Essen und alkoholfreie Getränke zur Verfügung.\n- Lautstärkevorgaben und Sperrzeiten der Location teilt der Auftraggeber dem DJ vorher mit.\n- Bei öffentlichen Veranstaltungen ist die Anmeldung bei der GEMA Sache des Auftraggebers.\n\n## § 5 Rücktritt durch den Auftraggeber\n\nEin Rücktritt muss in Textform (z. B. E-Mail) erfolgen. Da der DJ den Termin exklusiv freihält und andere Anfragen absagt, schuldet der Auftraggeber in diesem Fall eine pauschale Entschädigung:\n\n- bis 90 Tage vor der Veranstaltung: die geleistete Anzahlung\n- 89 bis 30 Tage vorher: 50 % der Gesamtvergütung\n- 29 bis 8 Tage vorher: 75 % der Gesamtvergütung\n- ab 7 Tage vorher: 90 % der Gesamtvergütung\n\nDem Auftraggeber bleibt der Nachweis gestattet, dass dem DJ kein oder ein wesentlich geringerer Schaden entstanden ist.\n\n## § 6 Abbruch der Veranstaltung\n\nWird die Veranstaltung aus Gründen, die der DJ nicht zu vertreten hat (z. B. Vorgaben der Location, Unwetter, Polizeieinsatz), vorzeitig beendet, bleibt die vereinbarte Vergütung vollständig geschuldet. Der DJ darf seine Leistung unterbrechen oder beenden, wenn Personen oder die Technik gefährdet sind (z. B. Gewalt, Nässe, Beschädigung durch Gäste) und eine Abhilfe trotz Hinweis nicht erfolgt.\n\n## § 7 Verhinderung des DJ\n\nIst der DJ durch Krankheit oder höhere Gewalt verhindert, bemüht er sich um einen gleichwertigen Ersatz-DJ, der nur mit Zustimmung des Auftraggebers eingesetzt wird. Gelingt das nicht, werden alle geleisteten Zahlungen vollständig erstattet. Weitergehende Ansprüche bestehen nur bei Vorsatz oder grober Fahrlässigkeit.\n\n## § 8 Haftung\n\nDer DJ haftet nur für Vorsatz und grobe Fahrlässigkeit. Die Haftung für Schäden aus der Verletzung von Leben, Körper oder Gesundheit bleibt unberührt. Für Schäden an der Technik des DJ, die durch Gäste verursacht werden, haftet der Auftraggeber.\n\n## § 9 Foto- und Videoaufnahmen\n\nDer DJ darf während der Veranstaltung Fotos und kurze Videos von seiner Arbeit, dem Aufbau und der Stimmung machen und diese für die eigene Werbung (Website, Instagram und andere soziale Medien) verwenden. Der Auftraggeber informiert seine Gäste vorab darüber. Personen, die nicht erkennbar veröffentlicht werden möchten, werden auf Hinweis entfernt oder unkenntlich gemacht. Die Einwilligung kann jederzeit für die Zukunft widerrufen werden.\n\n☐ Einverstanden    ☐ Nicht einverstanden (nur Aufnahmen ohne erkennbare Personen)\n\n{{#fotobox}}\nBilder aus der Fotobox werden nur mit gesonderter Zustimmung des Auftraggebers veröffentlicht.\n{{/fotobox}}\n\n## § 10 Schlussbestimmungen\n\nÄnderungen und Ergänzungen dieses Vertrags bedürfen der Textform. Sollte eine Bestimmung unwirksam sein, bleibt der Vertrag im Übrigen wirksam.\n\n\n{{firma.ort}}, {{heute}}\n\n[[unterschrift]]"
  },
  events: [],
  counters: {}
};
