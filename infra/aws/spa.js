/* exported handler */
// CloudFront Functions runtime 2.0, viewer-request, default S3 behavior only.
function handler(event) {
  const request = event.request;
  if (
    /^\/(?:matches\/(?:demo|external\/[\w-]+)|history(?:\/[\w-]+)?)?\/?$/.test(
      request.uri,
    )
  )
    request.uri = "/index.html";
  return request;
}
