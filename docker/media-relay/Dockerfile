FROM coturn/coturn:4.19.2-r0-debian
# The upstream executable has a privileged-port file capability. Nexus uses
# alternate unprivileged ports; create a fresh executable without that xattr.
USER root
RUN install -m 0755 /usr/bin/turnserver /usr/local/bin/nexus-turnserver
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/nexus-turnserver"]
CMD ["--log-file=stdout"]
