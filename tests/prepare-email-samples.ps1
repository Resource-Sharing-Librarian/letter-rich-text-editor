$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$letters=@(
 @{id='analytics-letter';xsl='Analytics Letter.txt';xml='Analytics Letter_XML.txt';name='Analytics Letter'},
 @{id='api-based-letter';xsl='API Based Letter_XSL.txt';xml='Default_XML.txt';name='API Based Letter'},
 @{id='automatic-loans-renew-notice';xsl='Automatic Loans Renew Notice_XSL.txt';xml='Automatic Loans Renew Notice_XML.txt';name='Automatic Loans Renew Notice'}
)
foreach($letter in $letters){
 $folder=Join-Path $root ('letters/'+$letter.id);$xslSource=Join-Path $folder $letter.xsl;$target=Join-Path $folder 'alma-default.xsl'
 if(Test-Path -LiteralPath $target){throw "Working template already exists: $target"}
 [IO.File]::Copy($xslSource,$target,$false)
 $doc=[Xml.XmlDocument]::new();$doc.PreserveWhitespace=$true;$doc.XmlResolver=$null;$doc.Load((Join-Path $folder $letter.xml));$index=0
 foreach($node in @($doc.SelectNodes('//*[not(*)]'))){
  $value=$node.InnerText.Trim();if(-not $value){continue};$index++;$name=$node.LocalName.ToLowerInvariant();$ancestors=@();$parent=$node.ParentNode;while($parent -and $parent.NodeType -eq 'Element'){$ancestors+=$parent.LocalName;$parent=$parent.ParentNode};$context=$ancestors -join '/'
  if($value -cmatch '^(true|false)$'){continue}
  $replacement=switch -Regex ($name){
   'mask|password|(^|_)pin($|_)|token|secret|checksum|salt' {'';break}
   '^(preferred_)?first_name$' {'Thor';break}
   '^(preferred_)?last_name$' {'Odinson';break}
   '^(letter_name|letter_type)$' {if($name -eq 'letter_name'){$letter.name}else{($letter.id -replace '-','')};break}
   '^report_name$' {'Example Library Report';break}
   '^report_deep_link$' {'https://library.example.edu/analytics/report';break}
   'email|address_from|address_to' {if($context -match 'user|receiver'){'thor.odinson@example.edu'}else{'circulation@olympus.example.edu'};break}
   'phone|fax' {'555-0100';break}
   '^title$|^line_title$|^title_alternate_graphic$' {"The Witch's Heart";break}
   '^(author|creator|creator_alternate_graphic)$' {'Gornichec, Genevieve';break}
   '^(patron_name|user_name|full_name|requester_name|operator_user_name)$' {'Odinson, Thor';break}
   '^name$' {if($context -match 'user|receiver|borrower'){'Odinson, Thor'}else{'Olympus State University'};break}
   'library_name|organization.*name|institution.*name|partner_name|owning_library|permanent_library' {'Olympus State University';break}
   '^line[1-5]$|^address[1-5]?$|street' {'123 Library Way';break}
   '^city$' {'Mt. Olympus';break}
   '^postal_code$|^zip' {'00000';break}
   '^state(_province)?$' {'CA';break}
   '^country(_display)?$' {'United States';break}
   '^publisher(_alternate_graphic)?$' {'Olympus University Press';break}
   'publication_place|^location(_name)?$|^circ_desk_name$' {'Olympus Library';break}
   '^subject$' {'Example library notification';break}
   '^message$|^message_body$|^messege$' {'Your library notification is ready.';break}
   '^isbn$' {'9781626193192';break}
   '^language$|^preferred_language$|^default_language$' {'en';break}
   'url|link|uri' {'https://library.example.edu/example';break}
   '(^|_)id($|_)|barcode|identifier|username|^user_primary_id$' {([string](1000000+$index));break}
   '(^|_)date($|_)|^full_date|calendar|timestamp|^start_date|^end_date' {'12/01/2026';break}
   '(^|_)time($|_)' {'09:00:00';break}
   '^year$' {'2026';break}
   default {
    if($value -cmatch '^(true|false)$'){$value}
    elseif($value -match '^\d{1,3}$'){$value}
    elseif($value -match '^\d+(\.\d+)?$'){'1'}
    elseif($value -match '^\d{2}/\d{2}/\d{4}$'){'12/01/2026'}
    elseif($value -cmatch '^(en|ACTIVE|INACTIVE|INTERNAL|EXTERNAL|PUBLIC|STAFF|PHYSICAL|DIGITAL|BOOK|Book|Article|USD|SIS|PERSONAL|WORK|LIBRARY)$'){$value}
    elseif($name -match 'code|^path$|organization_path'){'OLYMPUS'}
    else{'Example '+($node.LocalName -replace '_',' ')}
   }
  }
  $node.InnerText=[string]$replacement
 }
 $settings=[Xml.XmlWriterSettings]::new();$settings.Indent=$true;$settings.Encoding=[Text.UTF8Encoding]::new($false)
 $samplePath=Join-Path $folder 'sample.xml';if(Test-Path -LiteralPath $samplePath){throw "Working XML already exists: $samplePath"}
 $writer=[Xml.XmlWriter]::Create($samplePath,$settings);try{$doc.Save($writer)}finally{$writer.Dispose()}
 [pscustomobject]@{letter=$letter.id;anonymizedValues=$index;xslUnchanged=((Get-FileHash -LiteralPath $xslSource).Hash -eq (Get-FileHash -LiteralPath $target).Hash)}
}
