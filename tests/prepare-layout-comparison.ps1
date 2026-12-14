param([Parameter(Mandatory=$true)][string]$InputPath,[Parameter(Mandatory=$true)][string]$OutputPath)
$ErrorActionPreference='Stop'
$data=Get-Content -LiteralPath $InputPath -Raw | ConvertFrom-Json
function Compile([string]$Source){
 $doc=[System.Xml.XmlDocument]::new();$doc.PreserveWhitespace=$true;$doc.LoadXml($Source)
 $ns=[System.Xml.XmlNamespaceManager]::new($doc.NameTable);$ns.AddNamespace('xsl','http://www.w3.org/1999/XSL/Transform')
 foreach($node in @($doc.SelectNodes('/xsl:stylesheet/xsl:output',$ns))){[void]$node.ParentNode.RemoveChild($node)}
 $output=$doc.CreateElement('xsl','output','http://www.w3.org/1999/XSL/Transform');$output.SetAttribute('method','html');$output.SetAttribute('omit-xml-declaration','yes');$output.SetAttribute('indent','no');[void]$doc.DocumentElement.PrependChild($output)
 $compiled=[System.Xml.Xsl.XslCompiledTransform]::new();$reader=[System.Xml.XmlNodeReader]::new($doc)
 try{$compiled.Load($reader)}finally{$reader.Dispose()};return $compiled
}
function Render($Transform,[string]$Xml){
 $reader=[System.Xml.XmlReader]::Create([System.IO.StringReader]::new($Xml));$writer=[System.IO.StringWriter]::new()
 try{$Transform.Transform($reader,$null,$writer);return $writer.ToString().Replace('[editor-check]','').Replace("`r`n","`n")}finally{$reader.Dispose();$writer.Dispose()}
}
$original=Compile $data.originalSafe;$generated=Compile $data.generatedSafe;$untouched=Compile $data.untouchedSafe
$cases=@(foreach($case in $data.cases){[ordered]@{name=$case.name;original=Render $original $case.xml;generated=Render $generated $case.xml;untouched=Render $untouched $case.xml;fallback=$case.fallbackHtml}})
[System.IO.File]::WriteAllText($OutputPath,(@{cases=$cases}|ConvertTo-Json -Depth 8),[System.Text.UTF8Encoding]::new($false))
@{cases=$cases.Count;output=$OutputPath;untouchedExact=@($cases|Where-Object {$_.original -ceq $_.untouched}).Count}|ConvertTo-Json
