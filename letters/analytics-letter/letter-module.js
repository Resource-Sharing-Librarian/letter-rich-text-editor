window.EmailEditor.registerSavedLetter({
  id:'analytics-letter', name:'Analytics Letter', code:'ANALYTICS',
  template:'alma-default.xsl', previewFormat:'email',
  beginnerMode:true,
  fieldNames:{
    'xml-notification_data-report_name':'Report Name',
    'xml-notification_data-report_deep_link':'Report Link',
    'xml-notification_data-receivers-receiver-user-first_name':'Recipient First Name',
    'xml-notification_data-receivers-receiver-user-last_name':'Recipient Last Name'
  },
  describeSource(node) {
    if (node.localName === 'element' && node.getAttribute('name') === 'a' && node.querySelector('[select="/notification_data/report_deep_link"]')) {
      return 'Link to the report';
    }
  },
  samples:[['analytics-letter-sample','Analytics','sample.xml']]
});
