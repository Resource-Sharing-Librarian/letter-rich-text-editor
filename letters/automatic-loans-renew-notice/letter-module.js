window.EmailEditor.registerSavedLetter({
  id:'automatic-loans-renew-notice', name:'Automatic Loans Renew Notice', code:'AUTO-RENEW',
  template:'alma-default.xsl', previewFormat:'email',
  beginnerMode:true,
  fieldNames:{
    'xml-notification_data-item_loans-item_loan-title':'Loan Title',
    'xml-notification_data-item_loans-item_loan-due_date':'Due Date',
    'xml-notification_data-item_loans-item_loan-author':'Author'
  },
  describeSource(node) {
    if (node.localName === 'for-each' && node.getAttribute('select') === 'notification_data/item_loans/item_loan') {
      return 'Loan details for each renewed item';
    }
  },
  samples:[['automatic-loans-renew-notice-sample','Automatic Loans Renew Notice','sample.xml']]
});
