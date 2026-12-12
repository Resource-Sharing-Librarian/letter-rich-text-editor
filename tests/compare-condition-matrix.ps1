param([Parameter(Mandatory=$true)][string]$InputPath)
$ErrorActionPreference = 'Stop'
$matrix = Get-Content -LiteralPath $InputPath -Raw | ConvertFrom-Json
$xslNamespace = 'http://www.w3.org/1999/XSL/Transform'
function Parse-Stylesheet([string]$Source) {
  $document = [System.Xml.XmlDocument]::new()
  $document.PreserveWhitespace = $true
  $document.LoadXml($Source)
  $namespaces = [System.Xml.XmlNamespaceManager]::new($document.NameTable)
  $namespaces.AddNamespace('xsl',$xslNamespace)
  foreach ($output in @($document.SelectNodes('/xsl:stylesheet/xsl:output | /xsl:transform/xsl:output',$namespaces))) { [void]$output.ParentNode.RemoveChild($output) }
  $output = $document.CreateElement('xsl','output',$xslNamespace)
  $output.SetAttribute('method','xml')
  $output.SetAttribute('omit-xml-declaration','yes')
  [void]$document.DocumentElement.PrependChild($output)
  return ,$document
}
function Compile-Xsl($Document) {
  $transform = [System.Xml.Xsl.XslCompiledTransform]::new()
  $reader = [System.Xml.XmlNodeReader]::new($Document)
  try { $transform.Load($reader) } finally { $reader.Dispose() }
  return $transform
}
function Transform-Xsl($Transform,[string]$Xml,$Arguments) {
  $reader = [System.Xml.XmlReader]::Create([System.IO.StringReader]::new($Xml))
  $writer = [System.IO.StringWriter]::new()
  try { $Transform.Transform($reader,$Arguments,$writer); $result=[System.Xml.XmlDocument]::new();$result.PreserveWhitespace=$true;$result.LoadXml($writer.ToString());return ,$result }
  finally { $reader.Dispose();$writer.Dispose() }
}
function Visible-Text($Document) {
  $copy=$Document.CloneNode($true)
  foreach($node in @($copy.SelectNodes("//*[local-name()='head' or local-name()='style' or local-name()='script']"))) { [void]$node.ParentNode.RemoveChild($node) }
  return [regex]::Replace(([string]$copy.get_InnerText()).Replace('[editor-check]',''),'\s','')
}
function Image-Sources($Document) {
  $values=[System.Collections.Generic.List[string]]::new()
  foreach($image in $Document.SelectNodes("//*[local-name()='img']")) { $values.Add($image.GetAttribute('src').Trim()) }
  $values.Sort([System.StringComparer]::Ordinal)
  return ,@($values.ToArray())
}
$originalDocument=Parse-Stylesheet $matrix.originalSafe
$original=Compile-Xsl $originalDocument
$generated=Compile-Xsl (Parse-Stylesheet $matrix.generatedSafe)
$instrumented=Parse-Stylesheet $matrix.originalSafe
$ns=[System.Xml.XmlNamespaceManager]::new($instrumented.NameTable);$ns.AddNamespace('xsl',$xslNamespace)
$rules=[System.Collections.Generic.List[object]]::new()
$coverage=@{}
foreach($node in @($instrumented.SelectNodes('//xsl:if | //xsl:when | //xsl:for-each',$ns))) {
  $id=[string]$rules.Count
  $expression=if($node.LocalName -eq 'for-each') {'count('+$node.GetAttribute('select')+') > 0'} else {$node.GetAttribute('test')}
  $rules.Add([pscustomobject]@{id=$id;kind=$node.LocalName;expression=$expression})
  $coverage[$id]=[System.Collections.Generic.HashSet[string]]::new()
  $message=$instrumented.CreateElement('xsl','message',$xslNamespace)
  [void]$message.AppendChild($instrumented.CreateTextNode('COND:'+$id+':'))
  $value=$instrumented.CreateElement('xsl','value-of',$xslNamespace);$value.SetAttribute('select','boolean('+$expression+')');[void]$message.AppendChild($value)
  $anchor=if($node.LocalName -eq 'when') {$node.ParentNode} else {$node}
  [void]$anchor.ParentNode.InsertBefore($message,$anchor)
}
$traceTransform=Compile-Xsl $instrumented
$arguments=[System.Xml.Xsl.XsltArgumentList]::new()
$arguments.add_XsltMessageEncountered([System.Xml.Xsl.XsltMessageEncounteredEventHandler]{param($sender,$event)
  if($event.Message -match '^COND:(\d+):(true|false)$') { [void]$coverage[$Matches[1]].Add($Matches[2]) }
})
$rows=[System.Collections.Generic.List[object]]::new()
foreach($case in $matrix.cases) {
  $expected=Transform-Xsl $original $case.xml $null
  $actual=Transform-Xsl $generated $case.xml $null
  [void](Transform-Xsl $traceTransform $case.xml $arguments)
  $expectedText=Visible-Text $expected;$actualText=Visible-Text $actual
  $expectedImages=Image-Sources $expected;$actualImages=Image-Sources $actual
  $row=[ordered]@{name=$case.name;exportText=$expectedText -ceq $actualText;exportImages=($expectedImages -join "`n") -ceq ($actualImages -join "`n");fallbackText=$expectedText -ceq $case.fallbackText;fallbackImages=($expectedImages -join "`n") -ceq ($case.fallbackImages -join "`n")}
  if(-not $row.exportText -or -not $row.fallbackText) {
    $comparison=if(-not $row.exportText){$actualText}else{$case.fallbackText}
    $position=0;while($position -lt $expectedText.Length -and $position -lt $comparison.Length -and $expectedText[$position] -ceq $comparison[$position]){$position++}
    $start=[Math]::Max(0,$position-35)
    $row.difference=@{expected=$expectedText.Substring($start,[Math]::Min(160,$expectedText.Length-$start));actual=$comparison.Substring([Math]::Min($start,$comparison.Length),[Math]::Min(160,[Math]::Max(0,$comparison.Length-$start)))}
  }
  if(-not $row.exportImages -or -not $row.fallbackImages){$row.images=@{expected=$expectedImages;exported=$actualImages;fallback=$case.fallbackImages}}
  $rows.Add([pscustomobject]$row)
}
$incomplete=@($rules | Where-Object {$coverage[$_.id].Count -lt 2} | ForEach-Object {[pscustomobject]@{kind=$_.kind;expression=$_.expression;observed=@($coverage[$_.id])}})
$failures=@($rows | Where-Object {-not $_.exportText -or -not $_.exportImages -or -not $_.fallbackText -or -not $_.fallbackImages})
$report=[ordered]@{cases=$rows.Count;conditionSites=$rules.Count;bothOutcomesCovered=$rules.Count-$incomplete.Count;summary=@{exportText=@($rows|Where-Object exportText).Count;exportImages=@($rows|Where-Object exportImages).Count;fallbackText=@($rows|Where-Object fallbackText).Count;fallbackImages=@($rows|Where-Object fallbackImages).Count};uncovered=$incomplete;failures=$failures}
$reportPath=$InputPath+'.report.json'
[System.IO.File]::WriteAllText($reportPath,($report|ConvertTo-Json -Depth 12),[System.Text.UTF8Encoding]::new($false))
$summary=[ordered]@{report=$reportPath;cases=$report.cases;conditionSites=$report.conditionSites;bothOutcomesCovered=$report.bothOutcomesCovered;summary=$report.summary;uncovered=$incomplete;exampleFailures=@($failures|Select-Object -First 4)}
$summary|ConvertTo-Json -Depth 10
