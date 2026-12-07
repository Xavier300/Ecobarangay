(function (root) {
  let fonts;
  let busy = false;
  async function loadFonts() {
    fonts ||= Promise.all(
      ["Regular", "Bold"].map(async (style) => {
        const response = await fetch("/vendor/fonts/NotoSans-" + style + ".ttf");
        if (!response.ok) throw new Error("Could not load PDF fonts. Please retry.");
        const bytes = new Uint8Array(await response.arrayBuffer());
        let text = "";
        for (let offset = 0; offset < bytes.length; offset += 8192)
          text += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
        return btoa(text);
      }),
    ).catch((error) => {
      fonts = undefined;
      throw error;
    });
    return fonts;
  }
  const dateKey = (date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  async function exportSection({ permission, build }) {
    if (busy) return;
    busy = true;
    try {
      const actor = await root.EB.prepareOfficialExport(permission);
      const { title, slug, filters, tables } = build();
      if (!root.jspdf?.jsPDF) throw new Error("PDF export is unavailable. Reload this page.");
      const fontData = await loadFonts();
      if ((await root.EB.authorizeOfficialExport(permission)) !== actor)
        throw new Error("Your account changed. Reload before exporting.");
      const now = new Date();
      const generated = now.toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        dateStyle: "medium",
        timeStyle: "short",
      });
      const doc = new root.jspdf.jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
        compress: true,
      });
      ["normal", "bold"].forEach((style, index) => {
        const name = "NotoSans-" + style + ".ttf";
        doc.addFileToVFS(name, fontData[index]);
        doc.addFont(name, "NotoSans", style);
      });
      doc.setFont("NotoSans");
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const header = () => {
        doc.setTextColor(22, 69, 35);
        doc.setFont("NotoSans", "bold");
        doc.setFontSize(16);
        doc.text("EcoBarangay", 12, 12);
        doc.setFontSize(10);
        doc.text(title, 12, 25);
        doc.setFont("NotoSans", "normal");
        doc.setFontSize(9);
        doc.text("Barangay Calatagan Proper, Virac, Catanduanes", 12, 18);
        doc.setTextColor(65, 75, 68);
        doc.setFontSize(8);
        doc.text("Generated: " + generated + " (Asia/Manila)", 12, 31);
        doc.text(
          doc
            .splitTextToSize("Filters: " + (filters || "All authorized records"), pageWidth - 24)
            .slice(0, 3),
          12,
          36,
        );
      };
      let startY = 51;
      for (const table of tables) {
        doc.autoTable({
          head: [table.columns],
          body: table.rows.map((row) => row.map((value) => (value == null ? "" : String(value)))),
          startY,
          margin: { top: 51, right: 12, bottom: 14, left: 12 },
          styles: {
            font: "NotoSans",
            fontSize: 8,
            cellPadding: 2,
            overflow: "linebreak",
            valign: "top",
            lineWidth: 0.1,
            lineColor: [211, 222, 214],
          },
          headStyles: { fillColor: [22, 69, 35], textColor: 255, fontStyle: "bold" },
          alternateRowStyles: { fillColor: [247, 250, 247] },
          columnStyles: table.widths || {},
          showHead: "everyPage",
          rowPageBreak: "auto",
          didDrawPage: header,
        });
        startY = doc.lastAutoTable.finalY + 8;
        if (startY > pageHeight - 28 && table !== tables[tables.length - 1]) {
          doc.addPage();
          header();
          startY = 51;
        }
      }
      if (!tables.some((t) => t.rows.length)) {
        doc.setFontSize(10);
        doc.text("No authorized records match the selected filters.", 12, startY + 8);
      }
      const pages = doc.internal.getNumberOfPages();
      for (let page = 1; page <= pages; page++) {
        doc.setPage(page);
        doc.setFont("NotoSans", "normal");
        doc.setFontSize(8);
        doc.setTextColor(75, 85, 78);
        doc.text(`Page ${page} of ${pages}`, pageWidth - 12, pageHeight - 6, { align: "right" });
      }
      doc.save("EcoBarangay_" + slug + "_" + dateKey(now) + ".pdf");
    } catch (error) {
      root.alert(error.message || "Could not export PDF. Please retry.");
    } finally {
      busy = false;
    }
  }
  root.EBOfficialPDF = { exportSection };
})(window);
