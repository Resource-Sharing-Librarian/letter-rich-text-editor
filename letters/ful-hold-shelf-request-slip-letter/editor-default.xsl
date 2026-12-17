<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
xmlns:xsl="http://www.w3.org/1999/XSL/Transform">


<xsl:include href="header.xsl" />
<xsl:include href="senderReceiver.xsl" />
<xsl:include href="mailReason.xsl" />
<xsl:include href="footer.xsl" />
<xsl:include href="style.xsl" />
<xsl:include href="recordTitle.xsl" />
<xsl:variable name="LIBRARY_LOGO_URL">cid:logo.jpg</xsl:variable>
<xsl:template name="print-library-logo">
	<xsl:variable name="logo" select="normalize-space($LIBRARY_LOGO_URL)" />
	<xsl:if test="$logo != '' and $logo != 'ADD LOGO URL HERE'">
		<table border="0" cellspacing="0" cellpadding="0" style="width:350px; max-width:350px; margin:0; border-collapse:collapse;">
			<tr><td height="12">&#160;</td></tr>
			<tr>
				<td align="center" style="text-align:center; width:350px;">
					<img src="{$logo}" alt="Library Logo" style="display:block; margin:0 auto; height:100px; width:auto; max-width:350px;" />
				</td>
			</tr>
			<tr><td height="12">&#160;</td></tr>
		</table>
	</xsl:if>
</xsl:template>
<xsl:template name="format-create-date">
	<xsl:param name="date" />
	<xsl:param name="format" select="'numerical'" />
	<xsl:choose>
		<xsl:when test="$format = 'numerical-europe' and string-length(normalize-space($date)) = 10">
			<xsl:value-of select="substring($date, 4, 2)" /><xsl:text>/</xsl:text><xsl:value-of select="substring($date, 1, 2)" /><xsl:text>/</xsl:text><xsl:value-of select="substring($date, 7, 4)" />
		</xsl:when>
		<xsl:when test="$format = 'readable' and string-length(normalize-space($date)) = 10">
			<xsl:call-template name="month-name"><xsl:with-param name="month" select="substring($date, 1, 2)" /></xsl:call-template><xsl:text> </xsl:text><xsl:value-of select="number(substring($date, 4, 2))" /><xsl:text>, </xsl:text><xsl:value-of select="substring($date, 7, 4)" />
		</xsl:when>
		<xsl:when test="$format = 'readable-europe' and string-length(normalize-space($date)) = 10">
			<xsl:value-of select="number(substring($date, 4, 2))" /><xsl:text> </xsl:text><xsl:call-template name="month-name"><xsl:with-param name="month" select="substring($date, 4, 2)" /></xsl:call-template><xsl:text> </xsl:text><xsl:value-of select="substring($date, 7, 4)" />
		</xsl:when>
		<xsl:otherwise><xsl:value-of select="$date" /></xsl:otherwise>
	</xsl:choose>
</xsl:template>
<xsl:template name="month-name">
	<xsl:param name="month" />
	<xsl:choose>
		<xsl:when test="$month = '01'">January</xsl:when>
		<xsl:when test="$month = '02'">February</xsl:when>
		<xsl:when test="$month = '03'">March</xsl:when>
		<xsl:when test="$month = '04'">April</xsl:when>
		<xsl:when test="$month = '05'">May</xsl:when>
		<xsl:when test="$month = '06'">June</xsl:when>
		<xsl:when test="$month = '07'">July</xsl:when>
		<xsl:when test="$month = '08'">August</xsl:when>
		<xsl:when test="$month = '09'">September</xsl:when>
		<xsl:when test="$month = '10'">October</xsl:when>
		<xsl:when test="$month = '11'">November</xsl:when>
		<xsl:when test="$month = '12'">December</xsl:when>
	</xsl:choose>
</xsl:template>
<xsl:template name="spacer">
	<tr><td><br /></td></tr>
</xsl:template>
<xsl:template match="/">
	<html>
		<head>
		<xsl:call-template name="generalStyle" />
		</head>

			<body style="width:375px !important; max-width:375px !important; margin:0; overflow-wrap:break-word !important;">
			<h1>
				<b><xsl:value-of select="notification_data/user_for_printing/name"/></b>
			</h1>

			<table cellspacing="0" cellpadding="5" border="0">
				<!-- BEGIN OPTIONAL PATRON ID -->
				<xsl:if test="notification_data/request/work_flow_entity/user_id != ''">
					<tr>
						<td><b>Patron ID: </b><xsl:value-of select="notification_data/request/work_flow_entity/user_id"/></td>
					</tr>
				</xsl:if>
				<!-- END OPTIONAL PATRON ID -->
				<!-- BEGIN OPTIONAL CREATE DATE -->
				<xsl:if test="notification_data/request/create_date != ''">
					<tr>
						<td>
							<b>Received Date:&#160;</b>
							<xsl:call-template name="format-create-date">
								<xsl:with-param name="date" select="notification_data/request/create_date" />
								<xsl:with-param name="format" select="'numerical'" />
							</xsl:call-template>
						</td>
					</tr>
				</xsl:if>
				<!-- END OPTIONAL CREATE DATE -->
				<tr>
					<td><xsl:call-template name="print-library-logo" /></td>
				</tr>
<!-- FUL HOLD SHELF HEADER BARCODE -->
			</table>

			<div class="messageArea">
				<div class="messageBody">
					 <table cellspacing="0" cellpadding="5" border="0">
						<xsl:if  test="notification_data/request/manual_description != ''" >
						<tr>
							<td><b>Please Note: </b>Manual Description - <xsl:value-of select="notification_data/request/manual_description"/></td>
						</tr>
						</xsl:if>
						


						<xsl:if test="notification_data/proxy_requester/name">
							<tr>
								<td><b>Proxy Requester: </b><xsl:value-of select="notification_data/proxy_requester/name"/></td>
							</tr>
						</xsl:if>

						<!-- BEGIN METADATA: title -->
						<xsl:if test="notification_data/phys_item_display/title != ''">
							<tr><td><b>Title: </b><xsl:value-of select="notification_data/phys_item_display/title"/></td></tr>
						</xsl:if>
						<!-- END METADATA: title -->
						<!-- BEGIN METADATA: author -->
						<xsl:if test="notification_data/phys_item_display/author != ''">
							<tr><td><b>Author: </b><xsl:value-of select="notification_data/phys_item_display/author"/></td></tr>
						</xsl:if>
						<!-- END METADATA: author -->
						<!-- BEGIN METADATA: volume -->
						<xsl:if test="notification_data/phys_item_display/enum_a != ''">
							<tr><td><b>Volume: </b><xsl:value-of select="notification_data/phys_item_display/enum_a"/></td></tr>
						</xsl:if>
						<!-- END METADATA: volume -->
						<!-- BEGIN METADATA: issue -->
						<xsl:if test="notification_data/phys_item_display/enum_b != ''">
							<tr><td><b>Issue: </b><xsl:value-of select="notification_data/phys_item_display/enum_b"/></td></tr>
						</xsl:if>
						<!-- END METADATA: issue -->
						<!-- BEGIN METADATA: isbn -->
						<xsl:if test="notification_data/phys_item_display/isbn != '' or notification_data/request/record_display_section/isbn != ''">
							<tr>
								<td><b>ISBN: </b>
									<xsl:choose>
										<xsl:when test="notification_data/phys_item_display/isbn != ''"><xsl:value-of select="notification_data/phys_item_display/isbn"/></xsl:when>
										<xsl:otherwise><xsl:value-of select="notification_data/request/record_display_section/isbn"/></xsl:otherwise>
									</xsl:choose>
								</td>
							</tr>
						</xsl:if>
						<!-- END METADATA: isbn -->
						<!-- BEGIN METADATA: oclc-number -->
						<xsl:if test="notification_data/request/record_display_section/network_number != ''">
							<tr><td><b>OCLC Number: </b><xsl:value-of select="notification_data/request/record_display_section/network_number"/></td></tr>
						</xsl:if>
						<!-- END METADATA: oclc-number -->
						<!-- BEGIN METADATA: place-of-publication -->
						<xsl:if test="notification_data/request/record_display_section/place_of_publication != ''">
							<tr><td><b>Place of Publication: </b><xsl:value-of select="notification_data/request/record_display_section/place_of_publication"/></td></tr>
						</xsl:if>
						<!-- END METADATA: place-of-publication -->
						<!-- BEGIN METADATA: publication-date -->
						<xsl:if test="notification_data/phys_item_display/publication_date != '' or notification_data/request/record_display_section/date_of_publication != ''">
							<tr>
								<td><b>Publication Date: </b>
									<xsl:choose>
										<xsl:when test="notification_data/phys_item_display/publication_date != ''"><xsl:value-of select="notification_data/phys_item_display/publication_date"/></xsl:when>
										<xsl:otherwise><xsl:value-of select="notification_data/request/record_display_section/date_of_publication"/></xsl:otherwise>
									</xsl:choose>
								</td>
							</tr>
						</xsl:if>
						<!-- END METADATA: publication-date -->
						<!-- BEGIN METADATA: publisher -->
						<xsl:if test="notification_data/phys_item_display/publisher != '' or notification_data/request/record_display_section/publisher != ''">
							<tr>
								<td><b>Publisher: </b>
									<xsl:choose>
										<xsl:when test="notification_data/phys_item_display/publisher != ''"><xsl:value-of select="notification_data/phys_item_display/publisher"/></xsl:when>
										<xsl:otherwise><xsl:value-of select="notification_data/request/record_display_section/publisher"/></xsl:otherwise>
									</xsl:choose>
								</td>
							</tr>
						</xsl:if>
						<!-- END METADATA: publisher -->
						<!-- BEGIN METADATA: part -->
						<xsl:if test="notification_data/request/part != ''">
							<tr><td><b>Part: </b><xsl:value-of select="notification_data/request/part"/></td></tr>
						</xsl:if>
						<!-- END METADATA: part -->
						<!-- BEGIN METADATA: request-note -->
						<xsl:if test="notification_data/request/note != ''">
							<tr><td><b>Note: </b><xsl:value-of select="notification_data/request/note"/></td></tr>
						</xsl:if>
						<!-- END METADATA: request-note -->
						<!-- BEGIN OPTIONAL EXTERNAL ID -->
						<xsl:if test="normalize-space(notification_data/external_id) != ''">
							<tr>
								<td><b>External ID: </b><xsl:value-of select="notification_data/external_id"/></td>
							</tr>
						</xsl:if>
						<!-- END OPTIONAL EXTERNAL ID -->
						<!-- BEGIN METADATA: item-barcode -->
						<xsl:if test="notification_data/phys_item_display/barcode != ''">
							<tr><td><img src="cid:item_id_barcode.png" alt="Item Barcode" /></td></tr>
						</xsl:if>
						<!-- END METADATA: item-barcode -->
						<!-- BEGIN METADATA: external-id-barcode -->
						<xsl:if test="notification_data/external_id != ''">
							<tr><td><img src="cid:group_qualifier.png" alt="group_qualifier" /></td></tr>
						</xsl:if>
						<!-- END METADATA: external-id-barcode -->

						<xsl:if  test="notification_data/phys_item_display/shelving_location/string" >
							<xsl:if  test="notification_data/request/selected_inventory_type='ITEM'" >
							<tr>
								<td><b>Shelving Location for Item: </b>
								 <xsl:for-each select="notification_data/phys_item_display/shelving_location/string">
									<xsl:value-of select="."/>
								 &#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
							<xsl:if  test="notification_data/request/selected_inventory_type='HOLDING'" >
							<tr>
								<td><b>Shelving Locations for Holding: </b>
								<xsl:for-each select="notification_data/phys_item_display/shelving_location/string">
									<xsl:value-of select="."/>
								&#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
							<xsl:if  test="notification_data/request/selected_inventory_type='VIRTUAL_HOLDING'" >
							<tr>
								<td><b>Shelving Locations for Holding: </b>
								<xsl:for-each select="notification_data/phys_item_display/shelving_location/string">
									<xsl:value-of select="."/>
								&#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
						</xsl:if>
						<xsl:if  test="notification_data/phys_item_display/display_alt_call_numbers/string" >
							<xsl:if  test="notification_data/request/selected_inventory_type='ITEM'" >
							<tr>
								<td><b>Alternate Call Number: </b>
								 <xsl:for-each select="notification_data/phys_item_display/display_alt_call_numbers/string">
									<xsl:value-of select="."/>
								 &#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
							<xsl:if  test="notification_data/request/selected_inventory_type='HOLDING'" >
							<tr>
								<td><b>Alternate Call Number: </b>
								<xsl:for-each select="notification_data/phys_item_display/display_alt_call_numbers/string">
									<xsl:value-of select="."/>
								&#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
							<xsl:if  test="notification_data/request/selected_inventory_type='VIRTUAL_HOLDING'" >
							<tr>
								<td><b>Alternate Call Number: </b>
								<xsl:for-each select="notification_data/phys_item_display/display_alt_call_numbers/string">
									<xsl:value-of select="."/>
								&#160;
								 </xsl:for-each>
								</td>
							</tr>
							</xsl:if>
						</xsl:if>

						<xsl:if test="notification_data/request/system_notes != ''">
							<tr>
							<td><b>System Notes:</b><xsl:value-of select="notification_data/request/system_notes"/></td>
						</tr>
						</xsl:if>

						<!-- FUL HOLD SHELF LOWER BARCODE -->
<!-- BEGIN OPTIONAL CUSTOM MESSAGE -->
						<xsl:call-template name="spacer" />
						<tr>
							<td style="width:350px;">
								CUSTOM MESSAGE
							</td>
						</tr>
						<xsl:call-template name="spacer" />
						<!-- END OPTIONAL CUSTOM MESSAGE -->
						<!-- BEGIN OPTIONAL NOTE AREA -->
						<tr>
							<td style="width:350px;">
								<b>Item Condition:_________________________________</b>
							</td>
						</tr>
						<!-- END OPTIONAL NOTE AREA -->


					</table>
				</div>
			</div>




	





</body>
</html>


	</xsl:template>
</xsl:stylesheet>
