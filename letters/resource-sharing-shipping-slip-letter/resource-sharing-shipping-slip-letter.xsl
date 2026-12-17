<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
<xsl:variable name="counter" select="0"/>


<xsl:include href="header.xsl" />
<xsl:include href="senderReceiver.xsl" />
<xsl:include href="mailReason.xsl" />
<xsl:include href="footer.xsl" />
<xsl:include href="style.xsl" />
<xsl:include href="recordTitle.xsl" />

<xsl:template name="id-info">
   <xsl:param name="line"/>
   <xsl:variable name="first" select="substring-before($line,'//')"/>
   <xsl:variable name="rest" select="substring-after($line,'//')"/>
    <xsl:if test="$first = '' and $rest = '' ">
          <!--br/-->
      </xsl:if>
   <xsl:if test="$rest != ''">
       <xsl:value-of select="$rest"/><br/>
   </xsl:if>
   <xsl:if test="$rest = ''">
       <xsl:value-of select="$line"/><br/>
   </xsl:if>

</xsl:template>

  <xsl:template name="id-info-hdr">
        <xsl:call-template name="id-info">
            <xsl:with-param name="line" select="notification_data/incoming_request/external_request_id"/>
         </xsl:call-template>
</xsl:template>

<xsl:template match="/">
	<html>
		<head>
		<xsl:call-template name="generalStyle" />
		</head>

			<body>
			<xsl:attribute name="style">
				<xsl:call-template name="bodyStyleCss" /> <!-- style.xsl -->
			</xsl:attribute>

				<xsl:call-template name="head" /> <!-- header.xsl -->


			<div class="messageArea">
				<div class="messageBody">
					 <table cellspacing="0" cellpadding="5" border="0">

						<tr>
							<td>
								<b>Supplied To: </b>
								<xsl:value-of select="notification_data/partner_name"/>
							</td>
						</tr>

			            <tr>
			                <td>
			                  <b>Shipping Address: </b>
			                </td>
			            </tr>
			            
			            <xsl:if test="notification_data/incoming_request/borrowing_institution!=''">
                            <tr><td> <xsl:value-of select="notification_data/incoming_request/borrowing_institution"/></td></tr>
                        </xsl:if>

                        <xsl:if test="notification_data/incoming_request/borrowing_library!=''">
                           <tr><td> <xsl:value-of select="notification_data/incoming_request/borrowing_library"/></td></tr>
                        </xsl:if>

			            <xsl:for-each select="notification_data/partner_shipping_info_list/partner_shipping_info">
							<br></br>
							<table cellspacing="0" cellpadding="5" border="0">
								<xsl:attribute name="style">
									<xsl:call-template name="listStyleCss" /> <!-- style.xsl -->
								</xsl:attribute>
									<xsl:if test="address1!=''"><tr><td><xsl:value-of select="address1"/></td></tr></xsl:if>
									<xsl:if test="address2!=''"><tr><td><xsl:value-of select="address2"/></td></tr></xsl:if>
									<xsl:if test="address3!=''"><tr><td><xsl:value-of select="address3"/></td></tr></xsl:if>
									<xsl:if test="address4!=''"><tr><td><xsl:value-of select="address4"/></td></tr></xsl:if>
									<xsl:if test="address5!=''"><tr><td><xsl:value-of select="address5"/></td></tr></xsl:if>
									<xsl:if test="city!='' or state!='' or postal_code!=''"><tr><td><xsl:value-of select="city"/><xsl:if test="city!='' and state!=''">, </xsl:if><xsl:value-of select="state"/><xsl:if test="state!='' and postal_code!=''">&#160;</xsl:if><xsl:value-of select="postal_code"/></td></tr></xsl:if>
									<xsl:if test="country!=''"><tr><td><xsl:value-of select="country"/></td></tr></xsl:if>
							</table>
						</xsl:for-each>

					 <tr>
								<td><b>Email: </b> <xsl:value-of select="notification_data/email"/></td>
					 </tr>
					 <tr>
								<td><b>Phone: </b> <xsl:value-of select="notification_data/phone"/></td>
					 </tr>


				     <tr></tr>
				     <tr></tr>
				     <tr>
			                <td>
			                  <b>External ID: </b>
			                   <xsl:call-template name="id-info-hdr"/>
			                </td>
			         </tr>

			          <tr>
							  <td><b>My ID: </b><img src="externalId.png" alt="externalId" /></td>
				      </tr>

				      <xsl:if  test="notification_data/qualifier != ''" >
					      <tr>
								  <td><b>Qualifier: </b><img src="qualifier.png" alt="qualifier" /></td>
					      </tr>
				      </xsl:if>

				      <xsl:if  test="notification_data/group_qualifier != ''" >
					      <tr>
								  <td><b>Group Qualifier: </b><img src="group_qualifier.png" alt="group_qualifier" /></td>
					      </tr>
				      </xsl:if>

						<tr>
							<td>
								<b>Format: </b>
								<xsl:value-of select="notification_data/incoming_request/format"/>
							</td>
						</tr>

						<xsl:if  test="notification_data/incoming_request/needed_by_dummy/full_date" >
							<tr>
								<td>
									<b>Date Needed By: </b>
									<xsl:value-of select="notification_data/incoming_request/needed_by"/>
								</td>
							</tr>
						</xsl:if>

						<xsl:if  test="notification_data/incoming_request/note" >
							<tr>
								<td>
									<b>Request Note: </b>
									<xsl:value-of select="notification_data/incoming_request/note"/>
								</td>
							</tr>
						</xsl:if>

						<xsl:if  test="notification_data/incoming_request/requester_email" >
							<tr>
								<td>
									<b>Requester Email: </b>
									<xsl:value-of select="notification_data/incoming_request/requester_email"/>
								</td>
							</tr>
						</xsl:if>

						<xsl:if  test="notification_data/assignee != ''" >
							<tr>
								<td>
									<b>Assignee: </b>
									<xsl:value-of select="notification_data/assignee"/>
								</td>
							</tr>
						</xsl:if>

						<xsl:if  test="notification_data/item">
							<br></br>

							<tr>
							  <td><b>Item Barcode: </b><img src="Barcode1.png" alt="Barcode1" /></td>
							</tr>

							<tr>
								<td><xsl:value-of select="notification_data/item/title"/></td>
							</tr>

							<tr>
								<td>
									<b>Library: </b>
									<xsl:value-of select="notification_data/item/library_name"/>
								</td>
							</tr>

							<tr>
								<td><b>Location: </b><xsl:value-of select="notification_data/item/location_name"/></td>
							</tr>

							<xsl:if  test="shelving_location/string" >
								<tr>
									<td><b>Shelving Location for Item: </b>
									 <xsl:for-each select="shelving_location/string">
										<xsl:value-of select="."/>
									 &#160;
									 </xsl:for-each>
									</td>
								</tr>
							</xsl:if>
						</xsl:if>



			              <tr>
			                <td>
			                    <b>Title: </b>
     			                  <xsl:value-of select="notification_data/metadata/title"/>
                                  &#160;
                                <b>Author: </b>
			                      <xsl:value-of select="notification_data/metadata/author"/>
                                  &#160;
             	                <b>Volume: </b>
			                      <xsl:value-of select="notification_data/metadata/volume"/>
			                      &#160;
			                    <b>Issue: </b>
			                      <xsl:value-of select="notification_data/metadata/issue"/>
			                 </td>
			            </tr>



					</table>
				</div>
			</div>




	<xsl:call-template name="lastFooter" /> <!-- footer.xsl -->





</body>
</html>


	</xsl:template>
</xsl:stylesheet>
