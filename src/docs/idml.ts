import JSZip from "jszip";
import type { PageLayout } from "./pdfUtils";

const NS = 'xmlns:idPkg="http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging"';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const VER = "DOMVersion=\"8.0\"";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

function pageSpread(i: number, W: number, H: number, frames: string, yOffset: number) {
  return `${XML}<idPkg:Spread ${NS} ${VER}>
<Spread Self="usp${i}" PageCount="1" BindingLocation="0" AllowPageShuffle="true" ShowMasterItems="true" ItemTransform="1 0 0 1 0 ${n(yOffset)}" FlattenerOverride="Default">
<Page Self="upg${i}" GeometricBounds="0 0 ${n(H)} ${n(W)}" ItemTransform="1 0 0 1 ${n(-W / 2)} ${n(-H / 2)}" AppliedMaster="MasterSpread/ubm" Name="${i}" OverrideList="" TabOrder="" GridStartingPoint="TopOutside" UseMasterGrid="true" AppliedTrapPreset="TrapPreset/$ID/kDefaultTrapStyleName" MasterPageTransform="1 0 0 1 0 0">
<Properties><Descriptor type="list"><ListItem type="long">1</ListItem><ListItem type="string">${i}</ListItem></Descriptor></Properties>
</Page>
${frames}
</Spread>
</idPkg:Spread>`;
}

function frame(id: string, story: string, x: number, y: number, w: number, h: number) {
  return `<TextFrame Self="${id}" ParentStory="${story}" PreviousTextFrame="n" NextTextFrame="n" ContentType="TextType" ItemLayer="ulayer" ItemTransform="1 0 0 1 ${n(x)} ${n(y)}" AppliedObjectStyle="ObjectStyle/$ID/[Normal Text Frame]">
<Properties><PathGeometry><GeometryPathType PathOpen="false"><PathPointArray>
<PathPointType Anchor="0 0" LeftDirection="0 0" RightDirection="0 0"/>
<PathPointType Anchor="0 ${n(h)}" LeftDirection="0 ${n(h)}" RightDirection="0 ${n(h)}"/>
<PathPointType Anchor="${n(w)} ${n(h)}" LeftDirection="${n(w)} ${n(h)}" RightDirection="${n(w)} ${n(h)}"/>
<PathPointType Anchor="${n(w)} 0" LeftDirection="${n(w)} 0" RightDirection="${n(w)} 0"/>
</PathPointArray></GeometryPathType></PathGeometry></Properties>
<TextFramePreference TextColumnCount="1" AutoSizingType="Off"/>
</TextFrame>`;
}

function story(id: string, size: number, paragraphs: string[]) {
  const paras = paragraphs.map((p) =>
    `<ParagraphStyleRange AppliedParagraphStyle="ParagraphStyle/$ID/NormalParagraphStyle"><CharacterStyleRange AppliedCharacterStyle="CharacterStyle/$ID/[No character style]" PointSize="${n(size)}" FontStyle="Regular"><Properties><AppliedFont type="string">Arial</AppliedFont></Properties><Content>${esc(p)}</Content></CharacterStyleRange></ParagraphStyleRange>`,
  ).join("<Br/>\n");
  return `${XML}<idPkg:Story ${NS} ${VER}>
<Story Self="${id}" AppliedTOCStyle="n" TrackChanges="false" StoryTitle="$ID/" AppliedNamedGrid="n">
<StoryPreference OpticalMarginAlignment="false" OpticalMarginSize="12"/>
<InCopyExportOption IncludeGraphicProxies="true" IncludeAllResources="false"/>
${paras}
</Story>
</idPkg:Story>`;
}

/**
 * Builds an InDesign Markup Language (.idml) package: one page per PDF page,
 * with live, editable text frames placed where the text sat in the PDF.
 */
export async function buildIdml(pages: PageLayout[], title: string): Promise<Blob> {
  const zip = new JSZip();
  const put = (path: string, data: string, opts: { compression?: "STORE" | "DEFLATE" } = {}) => zip.file(path, data, { createFolders: false, ...opts });
  // The mimetype entry must be first and stored uncompressed.
  put("mimetype", "application/vnd.adobe.indesign-idml-package", { compression: "STORE" });
  put("META-INF/container.xml",
    `${XML}<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="designmap.xml" media-type="text/xml"/></rootfiles></container>`);

  const W = pages[0]?.width ?? 612;
  const H = pages[0]?.height ?? 792;

  const storyIds: string[] = [];
  const spreadSrc: string[] = [];
  let sIdx = 0;

  pages.forEach((pg, pi) => {
    const i = pi + 1;
    let frames = "";
    pg.blocks.forEach((b) => {
      sIdx++;
      const sid = `ustory${sIdx}`;
      storyIds.push(sid);
      put(`Stories/Story_${sid}.xml`, story(sid, b.size, b.paragraphs));
      // frame position is relative to the page centre (spread origin)
      frames += frame(`uframe${sIdx}`, sid, b.x - pg.width / 2, b.y - pg.height / 2, b.w, b.h) + "\n";
    });
    put(`Spreads/Spread_usp${i}.xml`, pageSpread(i, pg.width, pg.height, frames, pi * (pg.height + 40)));
    spreadSrc.push(`<idPkg:Spread src="Spreads/Spread_usp${i}.xml"/>`);
  });

  put("designmap.xml", `${XML}<?aid style="50" type="document" readerVersion="6.0" featureSet="257" product="8.0(370)" ?>
<Document ${NS} ${VER} Self="d" StoryList="${storyIds.join(" ")}" Name="${esc(title)}" ZeroPoint="0 0" ActiveLayer="ulayer" CMYKProfile="U.S. Web Coated (SWOP) v2" RGBProfile="sRGB IEC61966-2.1" SolidColorIntent="UseColorSettings" AfterBlendingIntent="UseColorSettings" DefaultImageIntent="UseColorSettings" RGBPolicy="PreserveEmbeddedProfiles" CMYKPolicy="CombineValues" AccurateLABSpots="false">
<Language Self="Language/$ID/English%3a USA" Name="$ID/English: USA" SingleQuotes="&#x2018;&#x2019;" DoubleQuotes="&#x201c;&#x201d;" PrimaryLanguageName="$ID/English" SublanguageName="$ID/USA" Id="269" HyphenationVendor="Proximity" SpellingVendor="Proximity"/>
<idPkg:Graphic src="Resources/Graphic.xml"/>
<idPkg:Fonts src="Resources/Fonts.xml"/>
<idPkg:Styles src="Resources/Styles.xml"/>
<idPkg:Preferences src="Resources/Preferences.xml"/>
<Layer Self="ulayer" Name="Layer 1" Visible="true" Locked="false" IgnoreWrap="false" ShowGuides="true" LockGuides="false" UI="true" Expendable="true" Printable="true"><Properties><LayerColor type="enumeration">LightBlue</LayerColor></Properties></Layer>
<idPkg:MasterSpread src="MasterSpreads/MasterSpread_ubm.xml"/>
${spreadSrc.join("\n")}
${storyIds.map((s) => `<idPkg:Story src="Stories/Story_${s}.xml"/>`).join("\n")}
</Document>`);

  put("MasterSpreads/MasterSpread_ubm.xml", `${XML}<idPkg:MasterSpread ${NS} ${VER}>
<MasterSpread Self="ubm" Name="A-Master" NamePrefix="A" BaseName="Master" ShowMasterItems="true" PageCount="1" OverriddenPageItemProps="" ItemTransform="1 0 0 1 0 0">
<Page Self="ubmp" GeometricBounds="0 0 ${n(H)} ${n(W)}" ItemTransform="1 0 0 1 ${n(-W / 2)} ${n(-H / 2)}" Name="A" OverrideList="" AppliedMaster="n" MasterPageTransform="1 0 0 1 0 0"/>
</MasterSpread>
</idPkg:MasterSpread>`);

  put("Resources/Graphic.xml", `${XML}<idPkg:Graphic ${NS} ${VER}>
<Color Self="Color/Black" Model="Process" Space="CMYK" ColorValue="0 0 0 100" ColorOverride="Specialblack" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Black" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937" SwatchColorGroupReference="n"/>
<Color Self="Color/Paper" Model="Process" Space="CMYK" ColorValue="0 0 0 0" ColorOverride="Specialpaper" AlternateSpace="NoAlternateColor" AlternateColorValue="" Name="Paper" ColorEditable="true" ColorRemovable="false" Visible="true" SwatchCreatorID="7937" SwatchColorGroupReference="n"/>
<Swatch Self="Swatch/None" Name="None" ColorEditable="false" ColorRemovable="false" Visible="true" SwatchCreatorID="7937" SwatchColorGroupReference="n"/>
<StrokeStyle Self="StrokeStyle/$ID/Solid" Name="$ID/Solid"/>
</idPkg:Graphic>`);

  put("Resources/Fonts.xml", `${XML}<idPkg:Fonts ${NS} ${VER}/>`);

  put("Resources/Styles.xml", `${XML}<idPkg:Styles ${NS} ${VER}>
<RootCharacterStyleGroup Self="ucsg">
<CharacterStyle Self="CharacterStyle/$ID/[No character style]" Imported="false" KeyboardShortcut="0 0" Name="$ID/[No character style]"/>
</RootCharacterStyleGroup>
<RootParagraphStyleGroup Self="upsg">
<ParagraphStyle Self="ParagraphStyle/$ID/[No paragraph style]" Name="$ID/[No paragraph style]" Imported="false" NextStyle="ParagraphStyle/$ID/[No paragraph style]" KeyboardShortcut="0 0"/>
<ParagraphStyle Self="ParagraphStyle/$ID/NormalParagraphStyle" Name="$ID/NormalParagraphStyle" Imported="false" NextStyle="ParagraphStyle/$ID/NormalParagraphStyle" KeyboardShortcut="0 0"/>
</RootParagraphStyleGroup>
<RootObjectStyleGroup Self="uosg">
<ObjectStyle Self="ObjectStyle/$ID/[None]" Name="$ID/[None]" Imported="false" KeyboardShortcut="0 0"/>
<ObjectStyle Self="ObjectStyle/$ID/[Normal Text Frame]" Name="$ID/[Normal Text Frame]" Imported="false" KeyboardShortcut="0 0"/>
</RootObjectStyleGroup>
</idPkg:Styles>`);

  put("Resources/Preferences.xml", `${XML}<idPkg:Preferences ${NS} ${VER}>
<DocumentPreference PageHeight="${n(H)}" PageWidth="${n(W)}" PagesPerDocument="${pages.length}" FacingPages="false" DocumentBleedTopOffset="0" DocumentBleedBottomOffset="0" DocumentBleedInsideOrLeftOffset="0" DocumentBleedOutsideOrRightOffset="0" PageBinding="LeftToRight" Intent="PrintIntent" ColumnDirection="Horizontal"/>
</idPkg:Preferences>`);

  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.adobe.indesign-idml-package", compression: "DEFLATE" });
}
