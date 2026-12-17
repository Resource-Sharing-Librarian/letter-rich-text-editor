param([Parameter(Mandatory=$true)][string]$InputPath,[Parameter(Mandatory=$true)][string]$OutputPath,[string]$PreviewDate=(Get-Date -Format 'MM/dd/yyyy'))
$ErrorActionPreference='Stop'
$data=Get-Content -LiteralPath $InputPath -Raw | ConvertFrom-Json
$cases=@(foreach($letter in $data.letters){
 $source=[Xml.XmlDocument]::new();$source.PreserveWhitespace=$true;$source.XmlResolver=$null;$source.LoadXml($letter.safe)
 $ns=[Xml.XmlNamespaceManager]::new($source.NameTable);$ns.AddNamespace('xsl','http://www.w3.org/1999/XSL/Transform')
 foreach($node in @($source.SelectNodes('/xsl:stylesheet/xsl:output',$ns))){[void]$node.ParentNode.RemoveChild($node)}
 $output=$source.CreateElement('xsl','output','http://www.w3.org/1999/XSL/Transform');$output.SetAttribute('method','html');$output.SetAttribute('omit-xml-declaration','yes');$output.SetAttribute('indent','no');[void]$source.DocumentElement.PrependChild($output)
 $compiled=[Xml.Xsl.XslCompiledTransform]::new();$compiled.Load([Xml.XmlNodeReader]::new($source))
 foreach($sample in $letter.samples){
  $xml=[Xml.XmlDocument]::new();$xml.XmlResolver=$null;$xml.LoadXml($sample.xml)
  $datePaths=@('borrowing_library_address/create_date','general_data/current_date','request/create_date','request/create_date_str','request/item_arrival_date','incoming_request/create_date','incoming_request/create_date_str','incoming_request/modification_date_str','incoming_request/print_slip_date','incoming_request/print_slip_date_dummy')
  foreach($datePath in $datePaths){foreach($node in $xml.SelectNodes('/notification_data/'+$datePath)){$node.InnerText=$PreviewDate}}
  $writer=[IO.StringWriter]::new();$compiled.Transform($xml,$null,$writer)
  [ordered]@{id=$letter.id;key=$sample.key;label=$sample.label;source=$letter.source;xml=$xml.OuterXml;html=$writer.ToString()}
 }
})
[IO.File]::WriteAllText($OutputPath,(@{cases=$cases}|ConvertTo-Json -Depth 6),[Text.UTF8Encoding]::new($false))
@{cases=$cases.Count;output=$OutputPath}|ConvertTo-Json
