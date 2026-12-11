<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">
  <xsl:include href="header.xsl"/>
  <xsl:include href="senderReceiver.xsl"/>
  <xsl:include href="mailReason.xsl"/>
  <xsl:include href="footer.xsl"/>
  <xsl:include href="style.xsl"/>
  <xsl:include href="recordTitle.xsl"/>
  <xsl:variable name="conta1">0</xsl:variable>
  <xsl:variable name="stepType" select="/notification_data/request/work_flow_entity/step_type"/>
  <xsl:variable name="externalRequestId" select="/notification_data/external_request_id"/>
  <xsl:variable name="externalSystem" select="/notification_data/external_system"/>
  <xsl:variable name="isDeposit" select="/notification_data/request/deposit_indicator"/>
  <xsl:variable name="isDigitalDocDelivery" select="/notification_data/digital_document_delivery"/>
  <xsl:variable name="fileUploaded" select="/notification_data/file_uploaded"/>
  <xsl:variable name="deliveryTime" select="/notification_data/delivery_time"/>
  <xsl:variable name="loanPeriod" select="/notification_data/loan_period"/>
  <xsl:variable name="patronCost" select="/notification_data/patron_cost"/>
  <xsl:variable name="isEbook" select="notification_data/resource_sharing_request/book_indication"/>
  <xsl:template match="/">
    <html>
      <xsl:if test="notification_data/languages/string">
        <xsl:attribute name="lang">
          <xsl:value-of select="notification_data/languages/string"/>
        </xsl:attribute>
      </xsl:if>
      <head>
        <title>
          <xsl:value-of select="notification_data/general_data/subject"/>
        </title>
        <xsl:call-template name="generalStyle"/>
      </head>
      <body>
        <xsl:attribute name="style">
          <xsl:call-template name="bodyStyleCss"/>
          <!-- style.xsl -->
        </xsl:attribute>
        <xsl:call-template name="head"/>
        <!-- header.xsl -->
        <div class="messageArea">
          <div class="messageBody">
            <p>Hello <xsl:value-of select="notification_data/user_for_printing/first_name"/><xsl:text> </xsl:text><xsl:value-of select="notification_data/user_for_printing/last_name"/>,</p>
            <p>Your request for a digital version of the following material has been completed.<br/></p>
            <xsl:if test="normalize-space(notification_data/resource_sharing_request/flat_d/journal_title) != ''">
              <p>
                <xsl:value-of select="notification_data/resource_sharing_request/flat_d/journal_title"/>
                <br/>
              </p>
            </xsl:if>
            <xsl:if test="normalize-space(notification_data/phys_item_display/title) != ''">
              <p>
                <xsl:value-of select="notification_data/phys_item_display/title"/>
                <br/>
              </p>
            </xsl:if>
            <xsl:if test="normalize-space(notification_data/resource_sharing_request/flat_d/chapter_title) != ''">
              <p>
                <xsl:value-of select="notification_data/resource_sharing_request/flat_d/chapter_title"/>
                <br/>
              </p>
            </xsl:if>
            <p>
              <xsl:if test="normalize-space(notification_data/download_url_local) != ''">
                <a>
                  <xsl:attribute name="href">
                    <xsl:value-of select="notification_data/download_url_local"/>
                  </xsl:attribute>
                  <xsl:text>View Digital Item</xsl:text>
                </a>
              </xsl:if>
              <xsl:if test="normalize-space(notification_data/download_url_saml) != ''">
                <a>
                  <xsl:attribute name="href">
                    <xsl:value-of select="notification_data/download_url_saml"/>
                  </xsl:attribute>
                  <xsl:text>View Digital Item</xsl:text>
                </a>
              </xsl:if>
              <xsl:if test="normalize-space(notification_data/download_url_cas) != ''">
                <a>
                  <xsl:attribute name="href">
                    <xsl:value-of select="notification_data/download_url_cas"/>
                  </xsl:attribute>
                  <xsl:text>View Digital Item</xsl:text>
                </a>
              </xsl:if>
              <strong>(Delete all but the one your campus uses, along with this note)</strong>
            </p>
            <p>PDF copies available for 30 days from receipt of this email. URL access to documents dependent on host site. Please save a copy before access expires. If there are any problems with the document please email <xsl:text>(Add Email Here)</xsl:text>.</p>
            <p>This document may have been supplied by another library through Resource Sharing and has had OCR (Optical Character Recognition) automatically applied by the software to make it more accessible, but the software is not perfect. If the document is missing OCR, or does not meet your accessibility needs, please send the document to ILL at <xsl:text>(Add Email Here)</xsl:text> so we can make it more accessible.</p>
            <p>Thank you,<br/>(Library Name)</p>
          </div>
        </div>
        <xsl:call-template name="lastFooter"/>
        <!-- footer.xsl -->
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>